import { readJson, route } from "@/lib/api";
import { getBrandOwned } from "@/lib/services/bundle";
import { deleteBrand, updateBrand } from "@/lib/services/domain";

export const GET = route<{ id: string }>(async (ctx, _req, { id }) => {
  const brand = await getBrandOwned(ctx, id);
  const [products, assets, sources, campaigns] = await Promise.all([
    ctx.repo.list("products", { brandId: id }),
    ctx.repo.list("brand_assets", { brandId: id }),
    ctx.repo.list("sources", { brandId: id }),
    ctx.repo.list("campaigns", { brandId: id }),
  ]);
  return { brand, products, assets: assets.map(({ storagePath: _s, ...a }) => a), sources, campaigns };
});
export const PATCH = route<{ id: string }>(async (ctx, req, { id }) => updateBrand(ctx, id, await readJson(req)));
export const DELETE = route<{ id: string }>(async (ctx, req, { id }) => deleteBrand(ctx, id, { cascade: new URL(req.url).searchParams.get("cascade") === "1" }));
