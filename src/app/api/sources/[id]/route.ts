import { route } from "@/lib/api";
import { getBrandOwned } from "@/lib/services/bundle";
import { fetchSource } from "@/lib/services/sources";
import { notFound } from "@/lib/util/errors";

export const POST = route<{ id: string }>(async (ctx, _req, { id }) => {
  const s = await ctx.repo.get("sources", id);
  if (!s) throw notFound("Izvor");
  await getBrandOwned(ctx, s.brandId);
  return (await fetchSource(ctx, s, true)).source;
});
export const DELETE = route<{ id: string }>(async (ctx, _req, { id }) => {
  const s = await ctx.repo.get("sources", id);
  if (!s) return;
  await getBrandOwned(ctx, s.brandId);
  await ctx.repo.remove("sources", id);
});
