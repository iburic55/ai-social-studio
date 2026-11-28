import { readJson, route } from "@/lib/api";
import { updateConcept } from "@/lib/services/domain";

export const PATCH = route<{ id: string }>(async (ctx, req, { id }) => updateConcept(ctx, id, await readJson(req)));
