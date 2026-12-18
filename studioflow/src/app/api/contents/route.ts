import { z } from "zod";
import { AppError, route, json } from "@/server/errors";
import { body } from "@/server/http";
import { repo, getBrand } from "@/server/repo";
import { planContent } from "@/server/ai/plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const projectId = new URL(req.url).searchParams.get("projectId") ?? undefined;
  return json({ contents: await repo().listContents(projectId) });
});

const Generate = z.object({
  projectId: z.string(),
  mediaIds: z.array(z.string()).min(1, "Odaberite barem jednu fotografiju").max(60),
  type: z.enum(["reel", "story", "carousel", "promo", "beforeAfter"]),
  style: z.enum(["elegant", "cinematic", "emotional", "modern", "minimal", "dynamic", "trendy"]),
  format: z.enum(["9:16", "4:5", "1:1", "16:9"]),
  title: z.string().trim().max(140).optional(),
});

/** "Generiraj sadržaj": builds an editable content plan from the selected photos. */
export const POST = route(async (req) => {
  const input = Generate.parse(await body(req));
  const project = await repo().getProject(input.projectId);
  if (!project) throw new AppError("Projekt nije pronađen.", 404);
  const all = await repo().listMedia(project.id);
  const byId = new Map(all.map((m) => [m.id, m]));
  const media = input.mediaIds.map((id) => byId.get(id)).filter((m) => m && m.kind !== "audio") as NonNullable<ReturnType<typeof byId.get>>[];
  if (!media.length) throw new AppError("Odabrane fotografije nisu pronađene u projektu.");
  if (input.type === "beforeAfter" && media.length < 2) throw new AppError("Before / After treba barem 2 fotografije (parovi: prije, poslije).");
  const content = planContent({ project, media, type: input.type, style: input.style, format: input.format, brand: await getBrand(), title: input.title });
  await repo().saveContent(content);
  return json({ content }, 201);
});
