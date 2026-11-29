import { readJson, route } from "@/lib/api";
import { planAssistant } from "@/lib/services/assistant";

export const maxDuration = 120;
export const POST = route(async (ctx, req) => planAssistant(ctx, await readJson(req)));
