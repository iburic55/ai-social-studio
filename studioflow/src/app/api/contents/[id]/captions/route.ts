import { z } from "zod";
import { AppError, route, json } from "@/server/errors";
import { body, type Params } from "@/server/http";
import { repo, getBrand } from "@/server/repo";
import { aiConfigured, captionsDemo, captionsOpenAI } from "@/server/ai/captions";

export const runtime = "nodejs";
export const maxDuration = 90;

const Req = z.object({ lang: z.enum(["hr", "en"]).default("hr"), mode: z.enum(["auto", "demo"]).default("auto") });

/** "Generiraj opis" — OpenAI when OPENAI_API_KEY is set, otherwise clearly-labelled demo texts. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const { lang, mode } = Req.parse(await body(req));
  const content = await repo().getContent((await params).id);
  if (!content) throw new AppError("Objava nije pronađena.", 404);
  const project = await repo().getProject(content.projectId);
  if (!project) throw new AppError("Projekt nije pronađen.", 404);
  const brand = await getBrand();
  const media = await repo().listMedia(project.id);
  const photos = content.clips.map((c) => media.find((m) => m.id === c.mediaId)).filter(Boolean) as typeof media;
  const caption = mode === "auto" && aiConfigured() ? await captionsOpenAI({ content, project, brand, lang, photos }) : captionsDemo({ content, project, brand, lang });
  const next = { ...content, captions: { ...content.captions, [lang]: caption }, updatedAt: Date.now() };
  await repo().saveContent(next);
  return json({ caption, content: next, ai: aiConfigured() ? "openai" : "demo" });
});
