import { fileResponse, route } from "@/lib/api";
import { getCampaignOwned } from "@/lib/services/bundle";
import { notFound } from "@/lib/util/errors";

export const GET = route<{ id: string }>(async (ctx, _req, { id }) => {
  const e = await ctx.repo.get("exports", id);
  if (!e) throw notFound("Izvoz");
  await getCampaignOwned(ctx, e.campaignId);
  const data = await ctx.storage.get(`${ctx.user.id}/campaigns/${e.campaignId}/exports/${e.id}.zip`);
  return fileResponse(data, "application/zip", e.fileName, true);
});
