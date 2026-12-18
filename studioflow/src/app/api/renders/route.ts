import { z } from "zod";
import { AppError, route, json } from "@/server/errors";
import { body } from "@/server/http";
import { repo } from "@/server/repo";
import { enqueueRender } from "@/server/render/queue";
import { ffmpegWorks } from "@/server/ffmpeg";

export const runtime = "nodejs";

const Req = z.object({ contentId: z.string(), quality: z.enum(["720p", "1080p"]).default("1080p") });

/** Start a background render. Returns immediately; poll GET /api/renders/:id. */
export const POST = route(async (req) => {
  const { contentId, quality } = Req.parse(await body(req));
  const content = await repo().getContent(contentId);
  if (!content) throw new AppError("Objava nije pronađena.", 404);
  if (!content.clips.length) throw new AppError("Dodajte barem jednu fotografiju u vremensku liniju.");
  const kind = content.type === "carousel" ? "zip" : "mp4";
  if (kind === "mp4" && !(await ffmpegWorks())) throw new AppError("FFmpeg nije dostupan na serveru — MP4 export nije moguć. Pogledajte README (FFMPEG_PATH).", 503);
  const job = await enqueueRender(contentId, quality, kind);
  return json({ job }, 202);
});
