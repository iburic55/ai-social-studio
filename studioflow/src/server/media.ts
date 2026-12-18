import "server-only";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import type { Media, MediaKind, PhotoScore } from "@/lib/types";
import { scoreGrey } from "@/lib/analysis";
import { uid } from "@/lib/util";
import { config } from "./config";
import { AppError } from "./errors";
import { probe, runFfmpeg } from "./ffmpeg";
import { storage, studioKey } from "./storage";

const WORK_LONG = 2160;
const THUMB_LONG = 560;

type Detected = { kind: MediaKind; mime: string; ext: string };

/** Detect file type from magic bytes (never trust the browser-provided type/extension). */
export function detect(buf: Buffer): Detected | null {
  const s = (a: number, b: number) => buf.subarray(a, b).toString("latin1");
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: "photo", mime: "image/jpeg", ext: "jpg" };
  if (s(0, 8) === "\x89PNG\r\n\x1a\n") return { kind: "photo", mime: "image/png", ext: "png" };
  if (s(0, 4) === "RIFF" && s(8, 12) === "WEBP") return { kind: "photo", mime: "image/webp", ext: "webp" };
  if (s(4, 8) === "ftyp") {
    const brand = s(8, 12);
    if (/^(M4A |M4B )/.test(brand)) return { kind: "audio", mime: "audio/mp4", ext: "m4a" };
    if (/^(heic|heix|mif1|msf1|avif)/.test(brand)) return null;
    if (brand === "qt  ") return { kind: "video", mime: "video/quicktime", ext: "mov" };
    return { kind: "video", mime: "video/mp4", ext: "mp4" };
  }
  if (s(0, 3) === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return { kind: "audio", mime: "audio/mpeg", ext: "mp3" };
  if (s(0, 4) === "RIFF" && s(8, 12) === "WAVE") return { kind: "audio", mime: "audio/wav", ext: "wav" };
  return null;
}

async function derivatives(img: Buffer) {
  const base = sharp(img, { failOn: "error" }).rotate(); // apply EXIF orientation
  const meta = await base.clone().metadata();
  let width = meta.width ?? 0;
  let height = meta.height ?? 0;
  if ((meta.orientation ?? 1) >= 5) [width, height] = [height, width];
  const work = await base.clone().resize(WORK_LONG, WORK_LONG, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  const thumb = await base.clone().resize(THUMB_LONG, THUMB_LONG, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toBuffer();
  const { data, info } = await base.clone().resize(128, 128, { fit: "inside" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const score: PhotoScore = scoreGrey(data, info.width, info.height);
  return { work, thumb, width, height, score };
}

const safeName = (n: string) => n.replace(/[^\p{L}\p{N}._ -]+/gu, "_").slice(0, 120) || "datoteka";

/** Store an upload. The original is saved byte-for-byte and never modified afterwards. */
export async function ingest(projectId: string, name: string, buf: Buffer, opts: { demo?: boolean } = {}): Promise<Media> {
  if (!buf.length) throw new AppError(`"${name}" je prazna datoteka.`);
  const t = detect(buf);
  if (!t && /^(heic|heix|mif1|msf1)/.test(buf.subarray(8, 12).toString("latin1")))
    throw new AppError(`"${name}" je HEIC (iPhone) fotografija — zasad nije podržana. Izvezite je kao JPG ili na iPhoneu uključite Postavke → Kamera → Formati → Najkompatibilnije.`, 415);
  if (!t) throw new AppError(`"${name}": format nije podržan. Podržano: JPG, PNG, WebP, MP4/MOV, MP3/M4A/WAV.`, 415);
  const limitMB = t.kind === "photo" ? config.limits.photoMB : t.kind === "video" ? config.limits.videoMB : config.limits.audioMB;
  if (buf.length > limitMB * 1024 * 1024) throw new AppError(`"${name}" je prevelika (${(buf.length / 1048576).toFixed(1)} MB, najviše ${limitMB} MB).`, 413);

  const id = uid("m_");
  const dir = studioKey("projects", projectId, id);
  const media: Media = {
    id,
    projectId,
    kind: t.kind,
    name: safeName(name),
    mime: t.mime,
    size: buf.length,
    width: 0,
    height: 0,
    favorite: false,
    demo: opts.demo || undefined,
    keys: { original: `${dir}/original.${t.ext}` },
    createdAt: Date.now(),
  };

  if (t.kind === "photo") {
    let d;
    try {
      d = await derivatives(buf);
    } catch {
      throw new AppError(`"${name}" se ne može pročitati kao fotografija (oštećena datoteka?).`, 422);
    }
    Object.assign(media, { width: d.width, height: d.height, score: d.score });
    await storage().put(media.keys.original, buf, t.mime);
    await storage().put(`${dir}/work.jpg`, d.work, "image/jpeg");
    await storage().put(`${dir}/thumb.jpg`, d.thumb, "image/jpeg");
    media.keys.work = `${dir}/work.jpg`;
    media.keys.thumb = `${dir}/thumb.jpg`;
    return media;
  }

  // video / audio: FFmpeg needs a file path
  const tmp = path.join(os.tmpdir(), `sf-${id}.${t.ext}`);
  await fs.writeFile(tmp, buf);
  try {
    const info = await probe(tmp);
    if (t.kind === "video") {
      if (!info.hasVideo) throw new AppError(`"${name}" ne sadrži video zapis.`, 422);
      const at = Math.min(1, info.durationSec / 3).toFixed(2);
      const { stdout } = await runFfmpeg(["-ss", at, "-i", tmp, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "2", "pipe:1"], { timeoutMs: 60_000 });
      if (!stdout.length) throw new AppError(`"${name}": ne mogu izdvojiti kadar iz videa.`, 422);
      const d = await derivatives(stdout);
      Object.assign(media, { width: d.width, height: d.height, score: d.score, durationSec: info.durationSec, hasAudio: info.hasAudio });
      await storage().put(`${dir}/work.jpg`, d.work, "image/jpeg");
      await storage().put(`${dir}/thumb.jpg`, d.thumb, "image/jpeg");
      media.keys.work = `${dir}/work.jpg`;
      media.keys.thumb = `${dir}/thumb.jpg`;
      // light H.264 copy (short side 720 px) so every browser — incl. iPhone/Android — can preview it in the editor
      const prev = path.join(os.tmpdir(), `sf-${id}-preview.mp4`);
      try {
        const r = await runFfmpeg(
          ["-y", "-i", tmp, "-vf", "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)',fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-pix_fmt", "yuv420p", ...(info.hasAudio ? ["-c:a", "aac", "-b:a", "96k"] : ["-an"]), "-movflags", "+faststart", prev],
          { timeoutMs: 15 * 60_000 },
        );
        if (r.code !== 0) throw new AppError(`"${name}": video se ne može pretvoriti za pregled.`, 422);
        await storage().put(`${dir}/preview.mp4`, await fs.readFile(prev), "video/mp4");
        media.keys.preview = `${dir}/preview.mp4`;
      } finally {
        await fs.rm(prev, { force: true });
      }
    } else {
      if (!info.hasAudio) throw new AppError(`"${name}" ne sadrži zvučni zapis.`, 422);
      media.durationSec = info.durationSec;
    }
    await storage().put(media.keys.original, buf, t.mime);
    return media;
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

export async function removeMediaFiles(m: Media) {
  await storage().remove([m.keys.original, m.keys.work, m.keys.thumb, m.keys.preview].filter(Boolean) as string[]);
}
