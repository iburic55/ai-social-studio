import "server-only";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import type { Brand, Content, RenderJob } from "@/lib/types";
import { activeClips, buildTimeline, drawFrame, drawSlide } from "@/lib/render/frame";
import { formatDims, QUALITY_LONG } from "@/lib/catalog";
import { slug } from "@/lib/util";
import { ffmpegPath } from "../config";
import { repo } from "../repo";
import { studioKey } from "../storage";
import { loadAssets, makeCanvas } from "./canvas";
import { localFile, VideoFrames } from "./video";
import { probe } from "../ffmpeg";

export const FPS = 30;

type Progress = (p: number) => void;

/**
 * Real MP4 render: every frame is drawn with the shared renderer and piped as raw
 * RGBA into FFmpeg (H.264, yuv420p, +faststart → plays on iPhone, Android, Instagram).
 * Video clips are decoded frame by frame from the original file (see ./video.ts).
 * Audio = optional licensed music + the clips' own sound, mixed with fades.
 */
export async function renderMp4(content: Content, brand: Brand, quality: RenderJob["quality"], onProgress: Progress): Promise<{ file: string; durationSec: number }> {
  const { w, h } = formatDims(content.format, QUALITY_LONG[quality]);
  const tl = buildTimeline(content);
  if (!tl.segments.length) throw new Error("Sadržaj nema nijednu fotografiju.");
  const assets = await loadAssets(content, brand);
  const total = tl.total;
  const frames = Math.ceil(total * FPS);
  const out = path.join(os.tmpdir(), `sf-render-${content.id}-${Date.now()}.mp4`);

  // ---- moving video clips ----
  const mediaList = await repo().listMedia(content.projectId);
  const mediaMap = new Map(mediaList.map((m) => [m.id, m]));
  const video = new VideoFrames(content.clips, mediaMap, w, h, FPS);
  if (video.count) assets.video = (clip) => video.frame(clip);

  // ---- audio: optional licensed music + sound of video clips ----
  const inputs: string[] = [];
  const filters: string[] = [];
  const labels: string[] = [];
  const temps: string[] = [];
  let next = 1;
  const clipAudio: { file: string; clip: Content["clips"][number]; start: number }[] = [];
  for (const [i, clip] of content.clips.entries()) {
    const m = mediaMap.get(clip.mediaId);
    if (m?.kind !== "video" || clip.audio === false) continue;
    const file = await video.sourceFile(m);
    const hasAudio = m.hasAudio ?? (await probe(file)).hasAudio;
    if (hasAudio) clipAudio.push({ file, clip, start: tl.segments[i].start });
  }
  if (content.audioMediaId) {
    const a = mediaMap.get(content.audioMediaId);
    if (a && a.kind === "audio") {
      const { file, temp } = await localFile(a.keys.original, a.id);
      if (temp) temps.push(file);
      inputs.push("-i", file);
      const fadeOut = Math.max(0, total - 1.5).toFixed(2);
      const vol = clipAudio.length ? 0.45 : 1; // music sits under the clips' own sound
      filters.push(`[${next}:a]volume=${vol},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOut}:d=1.5[m]`);
      labels.push("[m]");
      next++;
    }
  }
  for (const [k, c] of clipAudio.entries()) {
    inputs.push("-ss", (c.clip.trimStart ?? 0).toFixed(3), "-t", c.clip.duration.toFixed(3), "-i", c.file);
    const ms = Math.round(c.start * 1000);
    filters.push(`[${next}:a]asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.12,afade=t=out:st=${Math.max(0, c.clip.duration - 0.3).toFixed(2)}:d=0.3,adelay=${ms}:all=1[c${k}]`);
    labels.push(`[c${k}]`);
    next++;
  }

  const args = ["-hide_banner", "-nostdin", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-r", String(FPS), "-i", "pipe:0", ...inputs];
  args.push("-c:v", "libx264", "-preset", quality === "1080p" ? "medium" : "veryfast", "-crf", "19", "-maxrate", quality === "1080p" ? "12M" : "6M", "-bufsize", quality === "1080p" ? "24M" : "12M", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", String(FPS));
  if (labels.length) {
    // apad: the audio track always spans the whole video (silence where nothing plays)
    const mix = labels.length === 1 ? `${labels[0]}apad[aout]` : `${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=longest,alimiter=limit=0.95,apad[aout]`;
    args.push("-filter_complex", [...filters, mix].join(";"), "-map", "0:v:0", "-map", "[aout]", "-c:a", "aac", "-b:a", "192k");
  } else args.push("-an");
  args.push("-t", total.toFixed(3), "-movflags", "+faststart", out);

  const bin = ffmpegPath()!;
  const proc = spawn(bin, args, { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-8000)));
  const done = new Promise<number>((resolve, reject) => {
    proc.on("error", reject);
    proc.on("close", (code) => resolve(code ?? -1));
  });
  let broken = false;
  proc.stdin.on("error", () => (broken = true));

  const { canvas, ctx } = makeCanvas(w, h);
  try {
    for (let f = 0; f < frames; f++) {
      if (broken) break;
      const t = f / FPS;
      if (video.count) await video.prepare(activeClips(content, t, tl));
      drawFrame(ctx, w, h, content, brand, assets, t, { timeline: tl });
      const data = ctx.getImageData(0, 0, w, h).data;
      const ok = proc.stdin.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
      if (!ok) await new Promise<void>((r) => proc.stdin.once("drain", () => r()));
      if (f % 10 === 0) onProgress(f / frames);
      // let the event loop breathe (API requests stay responsive during renders)
      if (f % 4 === 0) await new Promise((r) => setImmediate(r));
    }
  } catch (e) {
    proc.kill("SIGKILL");
    await video.close();
    throw e;
  } finally {
    proc.stdin.end();
    void canvas;
  }
  const code = await done;
  await video.close();
  for (const f of temps) await fs.rm(f, { force: true });
  if (code !== 0) {
    await fs.rm(out, { force: true });
    throw new Error("FFmpeg greška: " + stderr.split("\n").filter(Boolean).slice(-3).join(" | "));
  }
  onProgress(1);
  return { file: out, durationSec: total };
}

/** Carousel: one PNG per slide (+ end slide) zipped together. */
export async function renderCarouselZip(content: Content, brand: Brand, onProgress: Progress): Promise<Buffer> {
  const { w, h } = formatDims(content.format, 1350);
  const assets = await loadAssets(content, brand);
  const zip = new JSZip();
  const n = content.clips.length + (content.endScreen ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const { canvas, ctx } = makeCanvas(w, h);
    drawSlide(ctx, w, h, content, brand, assets, i);
    zip.file(`${String(i + 1).padStart(2, "0")}.png`, await canvas.encode("png"));
    onProgress((i + 1) / n);
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

export async function renderCoverJpeg(content: Content, brand: Brand): Promise<Buffer> {
  const { w, h } = formatDims(content.format, 1920);
  const assets = await loadAssets(content, brand);
  const { canvas, ctx } = makeCanvas(w, h);
  const { drawCoverImage } = await import("@/lib/render/frame");
  drawCoverImage(ctx, w, h, content, brand, assets);
  return canvas.encode("jpeg", 90);
}

export function outputKey(content: Content, jobId: string, ext: string) {
  return studioKey("renders", content.id, `${jobId}.${ext}`);
}

export function outputName(content: Content, ext: string) {
  return `${slug(content.title) || "studioflow"}-${content.format.replace(":", "x")}.${ext}`;
}
