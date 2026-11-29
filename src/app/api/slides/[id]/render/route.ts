import { fileResponse, route } from "@/lib/api";
import { toJpeg } from "@/lib/render/render";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { buildRenderInput } from "@/lib/services/render-slide";
import { renderSlide } from "@/lib/render/render";
import { notFound } from "@/lib/util/errors";
import { newId, nowIso } from "@/lib/util/ids";

export const GET = route<{ id: string }>(async (ctx, req, { id }) => {
  const slide = await ctx.repo.get("carousel_slides", id);
  if (!slide) throw notFound("Slajd");
  const b = await loadCampaignBundle(ctx, slide.campaignId);
  const url = new URL(req.url);
  const fmt = url.searchParams.get("format") === "jpg" ? "jpg" : "png";
  const download = url.searchParams.get("download") === "1";
  const total = b.slides.filter((s) => s.conceptId === slide.conceptId && s.format === slide.format).length;
  const input = await buildRenderInput(ctx, { slide, brand: b.brand, campaign: b.campaign, assets: b.assets, images: b.images, total });
  const { png } = await renderSlide(input);
  const data = fmt === "jpg" ? await toJpeg(png) : png;
  const concept = b.concepts.find((c) => c.id === slide.conceptId);
  const fileName = `${(concept?.title ?? "slajd").replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-${slide.format}-${slide.order + 1}.${fmt}`;
  if (download) await ctx.repo.insert("exports", { id: newId(), campaignId: slide.campaignId, kind: fmt === "jpg" ? "slide_jpg" : "slide_png", fileName, sizeBytes: data.length, createdBy: ctx.user.name || ctx.user.email, createdAt: nowIso() });
  const res = fileResponse(data, fmt === "jpg" ? "image/jpeg" : "image/png", fileName, download);
  // versioned preview URLs (?v=<slide version>) can be cached by the browser for a while; downloads never
  if (!download && url.searchParams.has("v")) res.headers.set("cache-control", "private, max-age=900");
  return res;
});
