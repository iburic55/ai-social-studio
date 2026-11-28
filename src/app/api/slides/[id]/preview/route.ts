import { fileResponse, readJson, route } from "@/lib/api";
import { SlideContent } from "@/lib/domain/schemas";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { buildRenderInput } from "@/lib/services/render-slide";
import { renderSlide } from "@/lib/render/render";
import { notFound } from "@/lib/util/errors";
import { onlyProvided } from "@/lib/services/domain";

/** Render unsaved edits (live preview). Nothing is persisted. */
export const POST = route<{ id: string }>(async (ctx, req, { id }) => {
  const slide = await ctx.repo.get("carousel_slides", id);
  if (!slide) throw notFound("Slajd");
  const raw = await readJson(req);
  const patch = onlyProvided(SlideContent.partial().parse(raw), raw);
  const b = await loadCampaignBundle(ctx, slide.campaignId);
  const total = b.slides.filter((s) => s.conceptId === slide.conceptId && s.format === slide.format).length;
  const input = await buildRenderInput(ctx, { slide: { ...slide, ...patch }, brand: b.brand, campaign: b.campaign, assets: b.assets, images: b.images, total });
  const { png, layout } = await renderSlide(input);
  const res = fileResponse(png, "image/png");
  res.headers.set("x-layout-warnings", encodeURIComponent(JSON.stringify(layout.warnings)));
  return res;
});
