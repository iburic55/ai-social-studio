import { readJson, route } from "@/lib/api";
import { createCampaign, listCampaigns } from "@/lib/services/domain";

export const GET = route(async (ctx) => listCampaigns(ctx));
export const POST = route(async (ctx, req) => createCampaign(ctx, await readJson(req)));
