import type { CarouselSlide, ContentConcept, FormatKey, GeneratedImage, VisualStyle } from "@/lib/domain/schemas";
import { FORMATS, VisualStyle as VisualStyleSchema } from "@/lib/domain/schemas";
import { imagePrompt } from "@/lib/ai/prompts";
import { paletteFor } from "@/lib/render/layout";
import { AppError } from "@/lib/util/errors";
import { newId, nowIso } from "@/lib/util/ids";
import type { AISlide } from "@/lib/ai/schemas";
import type { StageContext, StageHandler } from "./types";
import type { AppContext } from "@/lib/context";

export function campaignStyle(s: StageContext): VisualStyle {
  const parsed = VisualStyleSchema.safeParse(s.bundle.campaign.brief.visualStyle);
  return parsed.success ? parsed.data : "editorial-dark";
}

export async function generateBackground(s: StageContext, concept: ContentConcept, opts: { slideId?: string | null; style: VisualStyle; format: FormatKey }): Promise<GeneratedImage> {
  const { ctx, bundle, providers, recordPrompt } = s;
  const prompt = imagePrompt(bundle.brand, bundle.campaign, concept, opts.style, FORMATS[opts.format].label);
  if (s.opts.instruction) prompt.user += `\nAdditional direction: ${s.opts.instruction}`;
  const promptId = await recordPrompt({ ...prompt, provider: providers.image.name, model: providers.image.model, conceptId: concept.id, slideId: opts.slideId ?? null });
  const pal = paletteFor(opts.style, bundle.brand.palette);
  const seed = `${concept.id}:${opts.slideId ?? "concept"}:${Date.now()}`;
  const portrait = opts.format !== "square";
  const img = await providers.image.generate({ prompt: prompt.user, width: 1024, height: portrait ? 1536 : 1024, seed, palette: { bg: pal.bg, accent: opts.style === "lime-pop" ? "#0B0D0C" : bundle.brand.palette.accent } });
  const id = newId();
  const storagePath = `${ctx.user.id}/campaigns/${bundle.campaign.id}/images/${id}.png`;
  await ctx.storage.put(storagePath, img.data, img.mimeType);
  return ctx.repo.insert("generated_images", {
    id,
    campaignId: bundle.campaign.id,
    conceptId: concept.id,
    slideId: opts.slideId ?? null,
    kind: "background",
    provider: img.provider ?? providers.image.name,
    model: img.model,
    mode: img.mode ?? providers.image.mode,
    promptId,
    storagePath,
    mimeType: img.mimeType,
    width: img.width,
    height: img.height,
    seed,
    createdAt: nowIso(),
  });
}

/* ───────────── 6. Image generation ───────────── */

export const imageGenerationStage: StageHandler = async (s) => {
  const { ctx, bundle, providers, opts } = s;
  const style = campaignStyle(s);
  const format: FormatKey = bundle.campaign.brief.formats[0] ?? "feed";
  if (opts.slideId) {
    const slide = bundle.slides.find((x) => x.id === opts.slideId);
    if (!slide) throw new AppError("Slajd nije pronađen", 404);
    const concept = bundle.concepts.find((c) => c.id === slide.conceptId)!;
    const img = await generateBackground(s, concept, { slideId: slide.id, style: slide.style, format: slide.format });
    await snapshotSlide(s, slide, { backgroundImageId: img.id }, `regenerirana pozadina (${img.provider})`);
    return { output: { images: [img.id], slideId: slide.id }, mode: providers.image.mode, provider: providers.image.name, model: img.model };
  }
  const targets = bundle.concepts.filter((c) => c.status !== "rejected" && (!opts.conceptId || c.id === opts.conceptId));
  if (!targets.length) throw new AppError("Nema koncepata za generiranje vizuala.", 422);
  const ids: string[] = [];
  let model = providers.image.model;
  let fallbacks = 0;
  for (const c of targets) {
    const img = await generateBackground(s, c, { style, format });
    model = img.model;
    if (img.mode === "mock" && providers.image.mode === "live") fallbacks++;
    ids.push(img.id);
    // point existing slides of this concept to the new background
    for (const sl of bundle.slides.filter((x) => x.conceptId === c.id && x.backgroundImageId)) await ctx.repo.update("carousel_slides", sl.id, { backgroundImageId: img.id, updatedAt: nowIso() });
  }
  const note =
    providers.image.mode === "mock"
      ? "MOCK: proceduralne pozadine (bez AI-ja)."
      : fallbacks
        ? `AI pozadine bez proizvoda i teksta; ${fallbacks}/${ids.length} proceduralno jer je besplatni servis bio preopterećen — ponovi fazu ili pojedini slajd.`
        : "AI pozadine bez proizvoda i teksta; ambalaža se dodaje iz službenog packshota.";
  return { output: { images: ids, note, fallbacks }, mode: fallbacks === ids.length ? "mock" : providers.image.mode, provider: providers.image.name, model };
};

/* ───────────── 7. Carousel ───────────── */

export async function snapshotSlide(s: { ctx: AppContext }, slide: CarouselSlide, patch: Partial<CarouselSlide>, note: string) {
  const { id: _id, conceptId: _c, campaignId: _cc, order: _o, format: _f, history, version, createdAt: _ca, updatedAt: _u, ...content } = slide;
  return s.ctx.repo.update("carousel_slides", slide.id, {
    ...patch,
    version: version + 1,
    history: [...history, { ...content, version, savedAt: nowIso(), savedBy: note }].slice(-30),
    updatedAt: nowIso(),
  });
}

export function latestCopyPlan(s: StageContext, conceptId: string): AISlide[] | null {
  for (const run of s.bundle.runs.filter((r) => r.stage === "copywriting" && r.status === "succeeded")) {
    const plan = (run.output as { concepts?: Record<string, { slides: AISlide[] }> } | undefined)?.concepts?.[conceptId];
    if (plan) return plan.slides;
  }
  return null;
}

export const carouselStage: StageHandler = async (s) => {
  const { ctx, bundle, opts } = s;
  const style = campaignStyle(s);
  const targets = bundle.concepts.filter((c) => c.status !== "rejected" && (!opts.conceptId || c.id === opts.conceptId));
  if (!targets.length) throw new AppError("Nema koncepata za slaganje slajdova.", 422);
  const created: string[] = [];
  for (const c of targets) {
    const plan = latestCopyPlan(s, c.id);
    if (!plan) throw new AppError(`Koncept "${c.title}" nema copy — pokreni AI copywriting.`, 422);
    const bg = bundle.images.filter((i) => i.conceptId === c.id && !i.slideId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (!bg) s.warn(`Koncept "${c.title}" nema generiranu pozadinu — slajdovi koriste čistu pozadinu palete.`);
    const packshots = bundle.assets.filter((a) => a.kind === "packshot" && a.official && a.productId && c.productIds.includes(a.productId));
    if (c.productIds.length && !packshots.length) s.warn(`Koncept "${c.title}": nema službenog packshota — proizvod se neće prikazati (ambalaža se nikad ne generira).`);
    await ctx.repo.removeWhere("carousel_slides", { conceptId: c.id });
    const formats = bundle.campaign.brief.formats.length ? bundle.campaign.brief.formats : (["feed"] as FormatKey[]);
    const now = nowIso();
    const rows: CarouselSlide[] = [];
    for (const format of formats) {
      // stories carry at most 3 frames: hook, product (if any), CTA
      const frames = format === "story" && plan.length > 3 ? [plan[0], ...plan.filter((p) => p.layout === "product").slice(0, 1), plan[plan.length - 1]] : plan;
      frames.forEach((sl, i) => {
        rows.push({
          id: newId(),
          conceptId: c.id,
          campaignId: bundle.campaign.id,
          order: i,
          format,
          layout: sl.layout,
          kicker: sl.kicker,
          headline: sl.headline,
          body: sl.body,
          ctaText: sl.ctaText,
          productAssetId: sl.useProduct || sl.layout === "product" ? (packshots[0]?.id ?? null) : null,
          backgroundImageId: bg?.id ?? null,
          style,
          showDemoBadge: bundle.campaign.isDemo,
          version: 1,
          history: [],
          createdAt: now,
          updatedAt: now,
        });
      });
    }
    await ctx.repo.insertMany("carousel_slides", rows);
    created.push(...rows.map((r) => r.id));
  }
  return { output: { slides: created.length, slideIds: created }, mode: "deterministic", provider: "composer", model: "layout-engine-v1" };
};
