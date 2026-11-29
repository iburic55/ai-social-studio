import { readJson, route } from "@/lib/api";
import { runCaptionTool } from "@/lib/services/caption-tools";

export const maxDuration = 120;

/** A/B variants, translation and hashtag research for one post — suggestions only, nothing is saved. */
export const POST = route(async (ctx, req) => runCaptionTool(ctx, await readJson(req)));
