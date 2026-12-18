import "server-only";
import path from "node:path";
import { existsSync } from "node:fs";

const env = (k: string) => process.env[k]?.trim() || undefined;

export const config = {
  dataDir: path.resolve(env("DATA_DIR") ?? path.join(process.cwd(), "data")),
  openaiKey: env("OPENAI_API_KEY"),
  openaiModel: env("OPENAI_MODEL") ?? "gpt-4o-mini",
  openaiBaseUrl: env("OPENAI_BASE_URL") ?? "https://api.openai.com/v1",
  supabaseUrl: env("SUPABASE_URL") ?? env("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseServiceKey: env("SUPABASE_SERVICE_ROLE_KEY"),
  supabaseBucket: env("SUPABASE_STORAGE_BUCKET") ?? "studioflow",
  studioId: env("STUDIO_ID") ?? "default",
  limits: {
    photoMB: Number(env("MAX_PHOTO_MB") ?? 40),
    videoMB: Number(env("MAX_VIDEO_MB") ?? 300),
    audioMB: Number(env("MAX_AUDIO_MB") ?? 30),
    perProject: Number(env("MAX_MEDIA_PER_PROJECT") ?? 300),
  },
};

export const useSupabase = () => Boolean(config.supabaseUrl && config.supabaseServiceKey);

let ffmpegCache: string | null | undefined;
/** FFMPEG_PATH → bundled ffmpeg-static → `ffmpeg` on PATH. */
export function ffmpegPath(): string | null {
  if (ffmpegCache !== undefined) return ffmpegCache;
  const fromEnv = env("FFMPEG_PATH");
  if (fromEnv && existsSync(fromEnv)) return (ffmpegCache = fromEnv);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const p = require("ffmpeg-static") as string | null;
    if (p && existsSync(p)) return (ffmpegCache = p);
  } catch {
    /* not installed */
  }
  for (const p of ["/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/opt/homebrew/bin/ffmpeg"]) if (existsSync(p)) return (ffmpegCache = p);
  return (ffmpegCache = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
}
