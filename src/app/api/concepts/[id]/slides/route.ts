import { readJson, route } from "@/lib/api";
import { addSlide } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => addSlide(ctx, id, await readJson(req)));
