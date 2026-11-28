import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { SourceKind } from "@/lib/domain/schemas";
import { getBrandOwned } from "@/lib/services/bundle";
import { ensureBrandSources, fetchSource } from "@/lib/services/sources";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => {
  const brand = await getBrandOwned(ctx, id);
  const { url, kind, fetch } = z.object({ url: z.string().url(), kind: SourceKind.default("other"), fetch: z.boolean().default(true) }).parse(await readJson(req));
  const all = await ensureBrandSources(ctx, brand, [{ url, kind }]);
  const src = all.find((s) => s.url === new URL(url).toString())!;
  return fetch ? (await fetchSource(ctx, src, true)).source : src;
});
