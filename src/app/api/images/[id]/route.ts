import { fileResponse, route } from "@/lib/api";
import { getCampaignOwned } from "@/lib/services/bundle";
import { notFound } from "@/lib/util/errors";

export const GET = route<{ id: string }>(async (ctx, _req, { id }) => {
  const img = await ctx.repo.get("generated_images", id);
  if (!img) throw notFound("Slika");
  await getCampaignOwned(ctx, img.campaignId);
  return fileResponse(await ctx.storage.get(img.storagePath), img.mimeType, `${id}.png`);
});
