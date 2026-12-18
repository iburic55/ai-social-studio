import { AppError, route, json } from "@/server/errors";
import type { Params } from "@/server/http";
import { repo } from "@/server/repo";
import { ingest } from "@/server/media";
import { config } from "@/server/config";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Upload ONE file per request (the browser uploads in parallel with progress). */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const project = await repo().getProject(id);
  if (!project) throw new AppError("Projekt nije pronađen.", 404);
  const existing = await repo().listMedia(id);
  if (existing.length >= config.limits.perProject) throw new AppError(`Projekt već ima najviše dopuštenih datoteka (${config.limits.perProject}).`, 409);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new AppError("Nedostaje datoteka.");
  const media = await ingest(id, file.name, Buffer.from(await file.arrayBuffer()));
  await repo().saveMedia(media);
  const fresh = (await repo().getProject(id))!;
  if (media.kind !== "audio") await repo().saveProject({ ...fresh, mediaOrder: [...fresh.mediaOrder, media.id], updatedAt: Date.now() });
  return json({ media }, 201);
});
