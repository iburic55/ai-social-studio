import { readJson, route } from "@/lib/api";
import { approveCampaign } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => approveCampaign(ctx, id, await readJson(req)));
