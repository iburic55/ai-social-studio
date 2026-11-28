import { readJson, route } from "@/lib/api";
import { deleteCampaign, updateCampaign } from "@/lib/services/domain";
import { workspaceView } from "@/lib/services/workspace";

export const GET = route<{ id: string }>(async (ctx, _req, { id }) => workspaceView(ctx, id));
export const PATCH = route<{ id: string }>(async (ctx, req, { id }) => updateCampaign(ctx, id, await readJson(req)));
export const DELETE = route<{ id: string }>(async (ctx, _req, { id }) => deleteCampaign(ctx, id));
