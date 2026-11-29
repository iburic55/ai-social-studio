import { readJson, route } from "@/lib/api";
import { scheduleConcept } from "@/lib/services/calendar";

/** Set or clear the planned publish time of one post (content calendar). */
export const PATCH = route<{ id: string }>(async (ctx, req, { id }) => scheduleConcept(ctx, id, await readJson(req)));
