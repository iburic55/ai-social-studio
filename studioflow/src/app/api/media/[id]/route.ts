import { z } from "zod";
import { AppError, route, json } from "@/server/errors";
import { body, type Params } from "@/server/http";
import { repo } from "@/server/repo";
import { removeMediaFiles } from "@/server/media";

export const runtime = "nodejs";
type P = Params<{ id: string }>;

const Patch = z.object({ favorite: z.boolean().optional(), name: z.string().trim().min(1).max(120).optional() });

export const PATCH = route<P>(async (req, { params }) => {
  const m = await repo().getMedia((await params).id);
  if (!m) throw new AppError("Datoteka nije pronađena.", 404);
  const next = { ...m, ...Patch.parse(await body(req)) };
  await repo().saveMedia(next);
  return json({ media: next });
});

export const DELETE = route<P>(async (_req, { params }) => {
  const m = await repo().getMedia((await params).id);
  if (!m) throw new AppError("Datoteka nije pronađena.", 404);
  const used = (await repo().listContents(m.projectId)).filter((c) => c.clips.some((cl) => cl.mediaId === m.id) || c.audioMediaId === m.id);
  if (used.length) throw new AppError(`Datoteka se koristi u: ${used.map((c) => c.title).join(", ")}. Prvo je uklonite iz tih objava.`, 409);
  await removeMediaFiles(m);
  await repo().deleteMedia(m.id);
  const p = await repo().getProject(m.projectId);
  if (p) await repo().saveProject({ ...p, mediaOrder: p.mediaOrder.filter((id) => id !== m.id), updatedAt: Date.now() });
  return json({ ok: true });
});
