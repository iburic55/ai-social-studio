import { AppError, route } from "@/server/errors";
import { sendFile, type Params } from "@/server/http";
import { repo } from "@/server/repo";
import { storage } from "@/server/storage";

export const runtime = "nodejs";

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const job = await repo().getRender((await params).id);
  if (!job || job.status !== "done" || !job.fileKey) throw new AppError("Video još nije spreman.", 404);
  const dl = new URL(req.url).searchParams.has("dl");
  return sendFile(req, await storage().get(job.fileKey), job.kind === "zip" ? "application/zip" : "video/mp4", { download: dl ? job.fileName : undefined });
});
