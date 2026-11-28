import { readJson, route } from "@/lib/api";
import { decideConcept } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => decideConcept(ctx, id, await readJson(req)));
