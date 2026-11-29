import { readJson, route } from "@/lib/api";
import { executeAction } from "@/lib/services/assistant";

export const maxDuration = 300;
/** Executes ONE action the user explicitly confirmed in the assistant panel. */
export const POST = route(async (ctx, req) => executeAction(ctx, (await readJson(req))?.action));
