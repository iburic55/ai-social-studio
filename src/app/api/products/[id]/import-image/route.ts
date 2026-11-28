import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { getBrandOwned } from "@/lib/services/bundle";
import { importOfficialImage } from "@/lib/services/sources";
import { notFound } from "@/lib/util/errors";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => {
  const p = await ctx.repo.get("products", id);
  if (!p) throw notFound("Proizvod");
  await getBrandOwned(ctx, p.brandId);
  const { url, notes } = z.object({ url: z.string().url(), notes: z.string().optional() }).parse(await readJson(req));
  const { storagePath: _s, ...a } = await importOfficialImage(ctx, { brandId: p.brandId, productId: p.id, url, productUrl: p.url, notes });
  return a;
});
