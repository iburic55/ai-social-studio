import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { restoreSlideVersion } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => {
  const { version } = z.object({ version: z.number().int() }).parse(await readJson(req));
  return restoreSlideVersion(ctx, id, version);
});
