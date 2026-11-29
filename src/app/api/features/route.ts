import { readJson, route } from "@/lib/api";
import { getFeatures, setFeatures } from "@/lib/services/feature-settings";

export const dynamic = "force-dynamic";
export const GET = route(async () => getFeatures());
/** Turn extra features on/off (same-origin JSON only — enforced by src/proxy.ts). */
export const PATCH = route(async (_ctx, req) => setFeatures(await readJson(req)));
