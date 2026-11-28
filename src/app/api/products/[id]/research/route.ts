import { route } from "@/lib/api";
import { getBrandOwned } from "@/lib/services/bundle";
import { researchProduct } from "@/lib/services/product-research";
import { notFound } from "@/lib/util/errors";

export const POST = route<{ id: string }>(async (ctx, _req, { id }) => {
  const p = await ctx.repo.get("products", id);
  if (!p) throw notFound("Proizvod");
  await getBrandOwned(ctx, p.brandId);
  return researchProduct(ctx, p, true);
});
