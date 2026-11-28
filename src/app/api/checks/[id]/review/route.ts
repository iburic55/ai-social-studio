import { readJson, route } from "@/lib/api";
import { reviewCheck } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => reviewCheck(ctx, id, await readJson(req)));
