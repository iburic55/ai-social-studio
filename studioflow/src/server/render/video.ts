import "server-only";
import { spawn, type ChildProcessByStdio } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Readable } from "node:stream";
import { createCanvas, type Canvas, type SKRSContext2D, type ImageData as NapiImageData } from "@napi-rs/canvas";
import type { Clip, Media } from "@/lib/types";
import type { Img } from "@/lib/render/frame";
import { ffmpegPath } from "../config";
import { storage } from "../storage";

/** Local path of a stored file (temp copy when storage is remote). */
export async function localFile(key: string, tag: string): Promise<{ file: string; temp: boolean }> {
  const local = storage().localPath?.(key);
  if (local) return { file: local, temp: false };
  const file = path.join(os.tmpdir(), `sf-${tag}-${Date.now()}${path.extname(key)}`);
  await fs.writeFile(file, await storage().get(key));
  return { file, temp: true };
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * Streams the frames of ONE timeline clip from FFmpeg as raw RGBA, scaled to cover the
 * output frame. Pull-based: the renderer asks for frame N, the reader decodes up to N
 * (renders only move forward in time), so memory stays at one frame per clip.
 * The source file is only read, never modified.
 */
class ClipReader {
  private proc: ChildProcessByStdio<null, Readable, Readable> | null = null;
  private ended = false;
  private index = -1;
  readonly canvas: Canvas;
  private ctx: SKRSContext2D;
  private img: NapiImageData;
  private frameBytes: number;
  private has = false;

  constructor(
    private file: string,
    private clip: Clip,
    private fw: number,
    private fh: number,
    private fps: number,
  ) {
    this.canvas = createCanvas(fw, fh);
    this.ctx = this.canvas.getContext("2d");
    this.img = this.ctx.createImageData(fw, fh);
    this.frameBytes = fw * fh * 4;
  }

  private start() {
    const args = [
      "-hide_banner", "-nostdin", "-loglevel", "error",
      "-ss", (this.clip.trimStart ?? 0).toFixed(3),
      "-i", this.file,
      "-t", (this.clip.duration + 0.5).toFixed(3),
      "-an",
      "-vf", `fps=${this.fps},scale=${this.fw}:${this.fh}:flags=bicubic,format=rgba`,
      "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1",
    ];
    this.proc = spawn(ffmpegPath()!, args, { stdio: ["ignore", "pipe", "pipe"] });
    this.proc.stderr.resume();
    this.proc.stdout.on("end", () => (this.ended = true));
    this.proc.on("error", () => (this.ended = true));
  }

  private readFrame(): Promise<Buffer | null> {
    const out = this.proc!.stdout;
    return new Promise((resolve) => {
      const tryRead = () => {
        const b = out.read(this.frameBytes) as Buffer | null;
        if (b) return done(b.length === this.frameBytes ? b : null);
        if (this.ended || out.readableEnded) {
          const rest = out.read() as Buffer | null; // partial tail → ignore
          void rest;
          return done(null);
        }
      };
      const done = (b: Buffer | null) => {
        out.off("readable", tryRead);
        out.off("end", tryRead);
        resolve(b);
      };
      out.on("readable", tryRead);
      out.on("end", tryRead);
      tryRead();
    });
  }

  /** Advance to frame `n` (relative to the clip start). Past the end of the source → hold last frame. */
  async seek(n: number) {
    if (!this.proc) this.start();
    while (this.index < n && !this.ended) {
      const b = await this.readFrame();
      if (!b) break;
      this.index++;
      if (this.index >= n || this.ended) {
        this.img.data.set(b);
        this.ctx.putImageData(this.img, 0, 0);
        this.has = true;
      }
    }
  }

  get frame(): Img | null {
    return this.has ? (this.canvas as unknown as Img) : null;
  }

  close() {
    this.proc?.kill("SIGKILL");
    this.proc = null;
  }
}

/** Provides moving-video frames to the shared renderer during an MP4 export. */
export class VideoFrames {
  private readers = new Map<string, ClipReader>();
  private files = new Map<string, { file: string; temp: boolean }>();

  constructor(
    private clips: Clip[],
    private media: Map<string, Media>,
    private outW: number,
    private outH: number,
    private fps: number,
  ) {}

  static isVideo(clip: Clip, media: Map<string, Media>) {
    return media.get(clip.mediaId)?.kind === "video";
  }

  get count() {
    return this.clips.filter((c) => VideoFrames.isVideo(c, this.media)).length;
  }

  private async reader(clip: Clip) {
    let r = this.readers.get(clip.id);
    if (r) return r;
    const m = this.media.get(clip.mediaId)!;
    let f = this.files.get(m.id);
    if (!f) this.files.set(m.id, (f = await localFile(m.keys.original, m.id)));
    // decode at "cover" size for the output frame (keeps aspect ratio, crisp, no wasted pixels)
    const s = Math.max(this.outW / m.width, this.outH / m.height);
    r = new ClipReader(f.file, clip, even(m.width * s), even(m.height * s), this.fps);
    this.readers.set(clip.id, r);
    return r;
  }

  /** Decode the frames needed for the visible clips; close readers of clips already finished. */
  async prepare(visible: { clip: Clip; sourceTime: number }[]) {
    const ids = new Set(visible.map((v) => v.clip.id));
    for (const v of visible) {
      if (!VideoFrames.isVideo(v.clip, this.media)) continue;
      const r = await this.reader(v.clip);
      const rel = Math.max(0, v.sourceTime - (v.clip.trimStart ?? 0));
      await r.seek(Math.floor(rel * this.fps + 1e-6));
    }
    // a clip that is no longer visible and lies before a visible one is done → free its FFmpeg
    // (keep everything during the end screen: the last clip fades out underneath it)
    if (!visible.length) return;
    const firstVisible = Math.min(...visible.map((v) => this.clips.indexOf(v.clip)).filter((i) => i >= 0));
    for (const [id, r] of this.readers) {
      const idx = this.clips.findIndex((c) => c.id === id);
      if (!ids.has(id) && idx < firstVisible) {
        r.close();
        this.readers.delete(id);
      }
    }
  }

  frame = (clip: Clip): Img | null => this.readers.get(clip.id)?.frame ?? null;

  async close() {
    for (const r of this.readers.values()) r.close();
    this.readers.clear();
    for (const f of this.files.values()) if (f.temp) await fs.rm(f.file, { force: true });
  }

  /** Local paths of source files (for audio mixing). */
  async sourceFile(m: Media) {
    let f = this.files.get(m.id);
    if (!f) this.files.set(m.id, (f = await localFile(m.keys.original, m.id)));
    return f.file;
  }
}
