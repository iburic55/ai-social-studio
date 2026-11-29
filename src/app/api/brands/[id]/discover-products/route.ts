import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { discoverProducts } from "@/lib/services/product-discovery";

export const maxDuration = 120;

/** Find product pages on the brand's own website (deterministic, no AI). Nothing is saved. */
export const POST = route<{ id: string }>(async (ctx, req, { id }) => {
  const body = z.object({ url: z.string().max(500).optional(), limit: z.number().int().optional(), q: z.string().max(80).optional() }).parse(await readJson(req).catch(() => ({})));
  return discoverProducts(ctx, id, body);
});
