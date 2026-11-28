import { readJson, route } from "@/lib/api";
import { deleteSlide, updateSlide } from "@/lib/services/domain";

export const PATCH = route<{ id: string }>(async (ctx, req, { id }) => updateSlide(ctx, id, await readJson(req)));
export const DELETE = route<{ id: string }>(async (ctx, _req, { id }) => deleteSlide(ctx, id));
