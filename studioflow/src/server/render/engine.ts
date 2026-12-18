import "server-only";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import type { Brand, Content, RenderJob } from "@/lib/types";
import { buildTimeline, drawFrame, drawSlide } from "@/lib/render/frame";
import { formatDims, QUALITY_LONG } from "@/lib/catalog";
import { slug } from "@/lib/util";
import { ffmpegPath } from "../config";
import { repo } from "../repo";
import { storage, studioKey } from "../storage";
import { loadAssets, makeCanvas } from "./canvas";

export const FPS = 30;

type Progress = (p: number) => void;

/**
 * Real MP4 render: every frame is drawn with the shared renderer and piped as raw
 * RGBA into FFmpeg (H.264, yuv420p, +faststart → plays on iPhone, Android, Instagram).
 * Optional user-supplied (licensed) audio track is mixed in with fades.
 */
export async function renderMp4(content: Content, brand: Brand, quality: RenderJob["quality"], onProgress: Progress): Promise<{ file: string; durationSec: number }> {
  const { w, h } = formatDims(content.format, QUALITY_LONG[quality]);
  const tl = buildTimeline(content);
  if (!tl.segments.length) throw new Error("Sadržaj nema nijednu fotografiju.");
  const assets = await loadAssets(content, brand);
  const total = tl.total;
  const frames = Math.ceil(total * FPS);
  const out = path.join(os.tmpdir(), `sf-render-${content.id}-${Date.now()}.mp4`);

  let audioPath: string | null = null;
  let audioTmp = false;
  if (content.audioMediaId) {
    const a = await repo().getMedia(content.audioMediaId);
    if (a && a.kind === "audio") {
      const local = storage().localPath?.(a.keys.original);
      if (local) audioPath = local;
      else {
        audioPath = path.join(os.tmpdir(), `sf-audio-${a.id}${path.extname(a.keys.original)}`);
        await fs.writeFile(audioPath, await storage().get(a.keys.original));
        audioTmp = true;
      }
    }
  }

  const args = ["-hide_banner", "-nostdin", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-r", String(FPS), "-i", "pipe:0"];
  if (audioPath) args.push("-i", audioPath);
  args.push("-c:v", "libx264", "-preset", quality === "1080p" ? "medium" : "veryfast", "-crf", "19", "-maxrate", quality === "1080p" ? "12M" : "6M", "-bufsize", quality === "1080p" ? "24M" : "12M", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", String(FPS));
  if (audioPath) {
    const fadeOut = Math.max(0, total - 1.5).toFixed(2);
    args.push("-map", "0:v:0", "-map", "1:a:0", "-af", `afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOut}:d=1.5`, "-c:a", "aac", "-b:a", "192k");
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
      drawFrame(ctx, w, h, content, brand, assets, f / FPS, { timeline: tl });
      const data = ctx.getImageData(0, 0, w, h).data;
      const ok = proc.stdin.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
      if (!ok) await new Promise<void>((r) => proc.stdin.once("drain", () => r()));
      if (f % 10 === 0) onProgress(f / frames);
      // let the event loop breathe (API requests stay responsive during renders)
      if (f % 4 === 0) await new Promise((r) => setImmediate(r));
    }
  } finally {
    proc.stdin.end();
    void canvas;
  }
  const code = await done;
  if (audioTmp && audioPath) await fs.rm(audioPath, { force: true });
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
