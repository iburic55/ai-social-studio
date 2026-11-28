import "server-only";
import type { AppContext } from "@/lib/context";
import type { Brand, Campaign, Caption } from "@/lib/domain/schemas";
import { forbidden, notFound } from "@/lib/util/errors";

export async function getBrandOwned(ctx: AppContext, brandId: string): Promise<Brand> {
  const brand = await ctx.repo.get("brands", brandId);
  if (!brand) throw notFound("Brend");
  if (brand.ownerId !== ctx.user.id) throw forbidden();
  return brand;
}

export async function getCampaignOwned(ctx: AppContext, campaignId: string): Promise<Campaign> {
  const c = await ctx.repo.get("campaigns", campaignId);
  if (!c) throw notFound("Kampanja");
  if (c.ownerId !== ctx.user.id) throw forbidden();
  return c;
}

export function latestCaptions(captions: Caption[]) {
  const map = new Map<string, Caption>();
  for (const c of captions) {
    const cur = map.get(c.conceptId);
    if (!cur || c.version > cur.version) map.set(c.conceptId, c);
  }
  return map;
}

/** Everything the workspace UI and the pipeline need about one campaign. */
export async function loadCampaignBundle(ctx: AppContext, campaignId: string) {
  const campaign = await getCampaignOwned(ctx, campaignId);
  const brand = await getBrandOwned(ctx, campaign.brandId);
  const [allProducts, assets, sources, concepts, captions, slides, images, prompts, checks, approvals, runs, exports] = await Promise.all([
    ctx.repo.list("products", { brandId: brand.id }),
    ctx.repo.list("brand_assets", { brandId: brand.id }),
    ctx.repo.list("sources", { brandId: brand.id }),
    ctx.repo.list("content_concepts", { campaignId }),
    ctx.repo.list("captions", { campaignId }),
    ctx.repo.list("carousel_slides", { campaignId }),
    ctx.repo.list("generated_images", { campaignId }),
    ctx.repo.list("prompts", { campaignId }),
    ctx.repo.list("quality_checks", { campaignId }),
    ctx.repo.list("approvals", { campaignId }),
    ctx.repo.list("stage_runs", { campaignId }),
    ctx.repo.list("exports", { campaignId }),
  ]);
  const products = allProducts.filter((p) => campaign.productIds.includes(p.id));
  return {
    campaign,
    brand,
    products,
    allProducts,
    assets,
    sources: sources.filter((s) => !s.campaignId || s.campaignId === campaignId),
    concepts: concepts.sort((a, b) => a.order - b.order),
    captions,
    latestCaptions: latestCaptions(captions),
    slides: slides.sort((a, b) => a.order - b.order),
    images,
    prompts,
    checks,
    approvals,
    runs: runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    exports,
  };
}
export type CampaignBundle = Awaited<ReturnType<typeof loadCampaignBundle>>;
