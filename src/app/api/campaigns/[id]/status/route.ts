import { readJson, route } from "@/lib/api";
import { setPublishStatus } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => setPublishStatus(ctx, id, await readJson(req)));
