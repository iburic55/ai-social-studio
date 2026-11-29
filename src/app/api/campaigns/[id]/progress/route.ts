import { route } from "@/lib/api";
import { getCampaignOwned } from "@/lib/services/bundle";

/** Lightweight polling endpoint for live progress (no outputs, only timestamps and counts). */
export const GET = route<{ id: string }>(async (ctx, _req, { id }) => {
  const campaign = await getCampaignOwned(ctx, id);
  const [runs, prompts, captions, images, concepts, slides] = await Promise.all([
    ctx.repo.list("stage_runs", { campaignId: id }),
    ctx.repo.list("prompts", { campaignId: id }),
    ctx.repo.list("captions", { campaignId: id }),
    ctx.repo.list("generated_images", { campaignId: id }),
    ctx.repo.list("content_concepts", { campaignId: id }),
    ctx.repo.list("carousel_slides", { campaignId: id }),
  ]);
  return {
    serverNow: new Date().toISOString(),
    stages: Object.fromEntries(Object.entries(campaign.stages).map(([k, v]) => [k, v.status])),
    concepts: concepts.filter((c) => c.status !== "rejected").length,
    runs: runs
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 80)
      .map((r) => ({ id: r.id, stage: r.stage, status: r.status, provider: r.provider, startedAt: r.startedAt, finishedAt: r.finishedAt, attempts: r.attempts, error: r.error })),
    prompts: prompts.map((p) => ({ createdAt: p.createdAt, templateId: p.templateId })),
    captions: captions.map((c) => c.createdAt),
    images: images.map((i) => i.createdAt),
    slides: slides.map((s) => s.updatedAt ?? s.createdAt),
  };
});
