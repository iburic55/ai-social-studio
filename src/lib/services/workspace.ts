import "server-only";
import type { AppContext } from "@/lib/context";
import { STAGES } from "@/lib/domain/schemas";
import { STAGE_META } from "@/lib/ai/stages/types";
import { stageState } from "@/lib/ai/orchestrator";
import { effectiveChecks, evaluateGate } from "@/lib/qa/gate";
import { providerStatus } from "@/lib/util/env";
import { loadCampaignBundle } from "./bundle";

/** JSON-serialisable view of a campaign for the workspace UI. */
export async function workspaceView(ctx: AppContext, campaignId: string) {
  const b = await loadCampaignBundle(ctx, campaignId);
  const gate = evaluateGate(b.campaign, b.concepts, b.checks, b.approvals);
  return {
    campaign: b.campaign,
    brand: b.brand,
    products: b.products,
    allProducts: b.allProducts,
    assets: b.assets.map(({ storagePath: _s, ...a }) => a),
    sources: b.sources,
    concepts: b.concepts,
    captions: Object.fromEntries(b.latestCaptions),
    captionHistory: b.captions.sort((x, y) => y.version - x.version),
    slides: b.slides,
    images: b.images.map(({ storagePath: _s, ...i }) => i),
    prompts: b.prompts.sort((x, y) => y.createdAt.localeCompare(x.createdAt)),
    checks: effectiveChecks(b.checks),
    approvals: b.approvals.sort((x, y) => y.createdAt.localeCompare(x.createdAt)),
    runs: b.runs.map(({ input: _i, ...r }) => r),
    exports: b.exports.sort((x, y) => y.createdAt.localeCompare(x.createdAt)),
    gate,
    stages: STAGES.map((key) => ({ key, ...STAGE_META[key], state: stageState(b.campaign, key) })),
    providers: providerStatus(),
  };
}
export type WorkspaceView = Awaited<ReturnType<typeof workspaceView>>;
