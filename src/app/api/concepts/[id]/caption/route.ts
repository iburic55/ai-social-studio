import { readJson, route } from "@/lib/api";
import { saveCaption } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => saveCaption(ctx, id, await readJson(req)));
