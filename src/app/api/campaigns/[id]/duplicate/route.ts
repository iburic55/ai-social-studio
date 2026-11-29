import { route } from "@/lib/api";
import { duplicateCampaign } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, _req, { id }) => duplicateCampaign(ctx, id));
