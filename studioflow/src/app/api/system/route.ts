import { route, json } from "@/server/errors";
import { config, ffmpegPath, useSupabase } from "@/server/config";
import { ffmpegWorks } from "@/server/ffmpeg";
import type { SystemInfo } from "@/lib/types";

export const runtime = "nodejs";

export const GET = route(async () => {
  const info: SystemInfo = {
    ai: config.openaiKey ? "openai" : "demo",
    aiModel: config.openaiKey ? config.openaiModel : undefined,
    storage: useSupabase() ? "supabase" : "local",
    ffmpeg: await ffmpegWorks(),
    ffmpegPath: ffmpegPath() ?? undefined,
    limits: config.limits,
  };
  return json(info);
});
