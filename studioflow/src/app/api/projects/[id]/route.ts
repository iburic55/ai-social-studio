import { z } from "zod";
import { AppError, route, json } from "@/server/errors";
import { body, type Params } from "@/server/http";
import { repo } from "@/server/repo";
import { storage } from "@/server/storage";
import { removeMediaFiles } from "@/server/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type P = Params<{ id: string }>;

async function load(id: string) {
  const p = await repo().getProject(id);
  if (!p) throw new AppError("Projekt nije pronađen.", 404);
  return p;
}

export const GET = route<P>(async (_req, { params }) => {
  const project = await load((await params).id);
  const [media, contents] = await Promise.all([repo().listMedia(project.id), repo().listContents(project.id)]);
  // order: saved order first, then anything not yet ordered (newest last)
  const pos = new Map(project.mediaOrder.map((id, i) => [id, i]));
  media.sort((a, b) => (pos.get(a.id) ?? 1e9 + a.createdAt) - (pos.get(b.id) ?? 1e9 + b.createdAt));
  return json({ project, media, contents });
});

const Patch = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  category: z.enum(["family", "wedding", "portrait", "beauty", "product", "event", "other"]).optional(),
  client: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(2000).optional(),
  mediaOrder: z.array(z.string()).max(2000).optional(),
});

export const PATCH = route<P>(async (req, { params }) => {
  const project = await load((await params).id);
  const patch = Patch.parse(await body(req));
  if (patch.mediaOrder) {
    const own = new Set((await repo().listMedia(project.id)).map((m) => m.id));
    patch.mediaOrder = patch.mediaOrder.filter((id) => own.has(id));
  }
  const next = { ...project, ...patch, updatedAt: Date.now() };
  await repo().saveProject(next);
  return json({ project: next });
});

/** Delete a project with all its files, contents and renders (user-confirmed in the UI). */
export const DELETE = route<P>(async (_req, { params }) => {
  const project = await load((await params).id);
  const [media, contents] = await Promise.all([repo().listMedia(project.id), repo().listContents(project.id)]);
  for (const c of contents) {
    const renders = await repo().listRenders(c.id);
    await storage().remove(renders.map((r) => r.fileKey).filter(Boolean) as string[]);
    await repo().deleteContent(c.id);
  }
  for (const m of media) {
    await removeMediaFiles(m);
    await repo().deleteMedia(m.id);
  }
  await repo().deleteProject(project.id);
  return json({ ok: true });
});
