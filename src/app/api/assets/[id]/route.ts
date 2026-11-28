import { z } from "zod";
import { fileResponse, readJson, route } from "@/lib/api";
import { getBrandOwned } from "@/lib/services/bundle";
import { notFound } from "@/lib/util/errors";

async function owned(ctx: Parameters<Parameters<typeof route>[0]>[0], id: string) {
  const a = await ctx.repo.get("brand_assets", id);
  if (!a) throw notFound("Asset");
  await getBrandOwned(ctx, a.brandId);
  return a;
}

export const GET = route<{ id: string }>(async (ctx, _req, { id }) => {
  const a = await owned(ctx, id);
  // SVG could carry scripts — always serve as download, never inline
  const svg = a.mimeType === "image/svg+xml";
  return fileResponse(await ctx.storage.get(a.storagePath), a.mimeType, a.fileName, svg);
});
export const PATCH = route<{ id: string }>(async (ctx, req, { id }) => {
  await owned(ctx, id);
  const patch = z.object({ official: z.boolean().optional(), productId: z.string().nullable().optional(), notes: z.string().optional(), kind: z.enum(["logo", "packshot", "photo", "document", "reference"]).optional() }).parse(await readJson(req));
  const { storagePath: _s, ...rest } = await ctx.repo.update("brand_assets", id, patch);
  return rest;
});
export const DELETE = route<{ id: string }>(async (ctx, _req, { id }) => {
  const a = await owned(ctx, id);
  await ctx.storage.remove(a.storagePath).catch(() => undefined);
  await ctx.repo.remove("brand_assets", id);
});
