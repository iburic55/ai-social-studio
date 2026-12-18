import { z } from "zod";
import { AppError, route, json } from "@/server/errors";
import { body, type Params } from "@/server/http";
import { repo } from "@/server/repo";
import { storage } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type P = Params<{ id: string }>;

async function load(id: string) {
  const c = await repo().getContent(id);
  if (!c) throw new AppError("Objava nije pronađena.", 404);
  return c;
}

export const GET = route<P>(async (_req, { params }) => {
  const content = await load((await params).id);
  const [project, media, renders] = await Promise.all([repo().getProject(content.projectId), repo().listMedia(content.projectId), repo().listRenders(content.id)]);
  return json({ content, project, media, renders });
});

const Caption = z.object({ lang: z.enum(["hr", "en"]), title: z.string().max(300), body: z.string().max(2200), hashtags: z.array(z.string().max(80)).max(30), cta: z.string().max(400), story: z.string().max(400), source: z.enum(["openai", "demo"]) });
const Patch = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  style: z.enum(["elegant", "cinematic", "emotional", "modern", "minimal", "dynamic", "trendy"]).optional(),
  format: z.enum(["9:16", "4:5", "1:1", "16:9"]).optional(),
  type: z.enum(["reel", "story", "carousel", "promo", "beforeAfter"]).optional(),
  clips: z.array(z.object({ id: z.string(), mediaId: z.string(), duration: z.number().min(0.4).max(12), trimStart: z.number().min(0).max(36000).optional(), audio: z.boolean().optional() })).max(60).optional(),
  transition: z.enum(["fade", "slide", "zoom", "wipe", "cut"]).optional(),
  textLayers: z
    .array(z.object({ id: z.string(), text: z.string().max(200), start: z.number().min(0).max(600), end: z.number().min(0).max(600), position: z.enum(["top", "center", "bottom"]), size: z.enum(["sm", "md", "lg"]), font: z.enum(["serif", "sans"]) }))
    .max(30)
    .optional(),
  showLogo: z.boolean().optional(),
  logoPosition: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]).optional(),
  endScreen: z.boolean().optional(),
  audioMediaId: z.string().nullable().optional(),
  coverMediaId: z.string().optional(),
  coverText: z.string().max(120).optional(),
  captions: z.object({ hr: Caption.optional(), en: Caption.optional() }).optional(),
  status: z.enum(["draft", "ready", "scheduled", "published"]).optional(),
  scheduledAt: z.number().nullable().optional(),
});

export const PATCH = route<P>(async (req, { params }) => {
  const content = await load((await params).id);
  const patch = Patch.parse(await body(req));
  if (patch.clips || patch.audioMediaId) {
    const own = new Map((await repo().listMedia(content.projectId)).map((m) => [m.id, m]));
    if (patch.clips?.some((c) => !own.has(c.mediaId) || own.get(c.mediaId)!.kind === "audio")) throw new AppError("Neispravna fotografija u vremenskoj liniji.");
    if (patch.audioMediaId && own.get(patch.audioMediaId)?.kind !== "audio") throw new AppError("Neispravan zvučni zapis.");
  }
  const next = { ...content, ...patch, scheduledAt: patch.scheduledAt === null ? undefined : (patch.scheduledAt ?? content.scheduledAt), updatedAt: Date.now() };
  await repo().saveContent(next);
  return json({ content: next });
});

export const DELETE = route<P>(async (_req, { params }) => {
  const content = await load((await params).id);
  const renders = await repo().listRenders(content.id);
  await storage().remove(renders.map((r) => r.fileKey).filter(Boolean) as string[]);
  await repo().deleteContent(content.id);
  return json({ ok: true });
});
