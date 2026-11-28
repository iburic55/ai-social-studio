import type { AppContext } from "@/lib/context";
import { STAGES, type Campaign, type StageKey, type StageRun, type StageState } from "@/lib/domain/schemas";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { AppError } from "@/lib/util/errors";
import { newId, nowIso, sha256, stableStringify } from "@/lib/util/ids";
import { resolveProviders, type Providers } from "./providers";
import { withRetry } from "./retry";
import { briefingStage, brandResearchStage, productResearchStage } from "./stages/research";
import { copywritingStage, strategyStage } from "./stages/content";
import { carouselStage, imageGenerationStage } from "./stages/visuals";
import { brandConsistencyStage, exportStage, qaStage } from "./stages/quality";
import { STAGE_META, type StageHandler, type StageOptions } from "./stages/types";

const HANDLERS: Record<StageKey, StageHandler> = {
  briefing: briefingStage,
  brand_research: brandResearchStage,
  product_research: productResearchStage,
  strategy: strategyStage,
  copywriting: copywritingStage,
  image_generation: imageGenerationStage,
  carousel: carouselStage,
  brand_consistency: brandConsistencyStage,
  qa: qaStage,
  export: exportStage,
};

const OK_DEP = new Set(["done", "approved", "stale"]);

export function stageState(c: Campaign, stage: StageKey): StageState {
  return c.stages[stage] ?? { status: "idle", lastRunId: null, approvedBy: null, approvedAt: null, error: null, updatedAt: null };
}

/** All stages that (transitively) depend on `stage`. */
export function downstreamOf(stage: StageKey): StageKey[] {
  const out = new Set<StageKey>();
  const visit = (s: StageKey) => {
    for (const k of STAGES) if (STAGE_META[k].dependsOn.includes(s) && !out.has(k)) {
      out.add(k);
      visit(k);
    }
  };
  visit(stage);
  return [...out];
}

export function checkDependencies(c: Campaign, stage: StageKey) {
  const missing = STAGE_META[stage].dependsOn.filter((d) => !OK_DEP.has(stageState(c, d).status));
  if (missing.length) throw new AppError(`Najprije dovrši: ${missing.map((m) => STAGE_META[m].label).join(", ")}`, 409, "dependency", { missing });
}

async function setStage(ctx: AppContext, campaignId: string, stage: StageKey, patch: Partial<StageState>, extra?: (stages: Campaign["stages"]) => void) {
  const c = (await ctx.repo.get("campaigns", campaignId))!;
  const stages = { ...c.stages, [stage]: { ...stageState(c, stage), ...patch, updatedAt: nowIso() } };
  extra?.(stages);
  return ctx.repo.update("campaigns", campaignId, { stages, status: c.status === "draft" ? "in_progress" : c.status, updatedAt: nowIso() });
}

/**
 * Run a single pipeline stage: dependency check → run record → handler (with retries)
 * → persist output → mark downstream stages stale. Every outcome is stored in `stage_runs`.
 */
export async function runStage(ctx: AppContext, campaignId: string, stage: StageKey, opts: StageOptions = {}, providers: Providers = resolveProviders()): Promise<StageRun> {
  let bundle = await loadCampaignBundle(ctx, campaignId);
  const st = stageState(bundle.campaign, stage);
  if (st.status === "running" && st.updatedAt && Date.now() - Date.parse(st.updatedAt) < 10 * 60_000) {
    throw new AppError(`Faza ${STAGE_META[stage].label} je već u tijeku.`, 409, "running");
  }
  checkDependencies(bundle.campaign, stage);

  const runId = newId();
  const input = { stage, opts, campaign: bundle.campaign.updatedAt, brief: bundle.campaign.brief, concepts: bundle.concepts.map((c) => [c.id, c.version, c.status]) };
  const promptIds: string[] = [];
  const warnings: string[] = [];
  const startedAt = nowIso();
  await ctx.repo.insert("stage_runs", {
    id: runId, campaignId, stage, status: "running", mode: "deterministic", provider: "", model: "", inputHash: sha256(stableStringify(input)),
    input, error: "", attempts: 1, promptIds: [], warnings: [], startedAt, finishedAt: null,
  });
  await setStage(ctx, campaignId, stage, { status: "running", error: null, lastRunId: runId });

  try {
    const { value: result, attempts } = await withRetry(
      async (attempt) => {
        if (attempt > 1) bundle = await loadCampaignBundle(ctx, campaignId);
        return HANDLERS[stage]({
          ctx,
          bundle,
          providers,
          opts,
          runId,
          warn: (m) => warnings.push(m),
          recordPrompt: async (p) => {
            const id = newId();
            await ctx.repo.insert("prompts", { id, campaignId, stage, conceptId: p.conceptId ?? null, slideId: p.slideId ?? null, templateId: p.templateId, templateVersion: p.templateVersion, system: p.system, user: p.user, provider: p.provider, model: p.model, createdAt: nowIso() });
            promptIds.push(id);
            return id;
          },
        });
      },
      { retries: 2, onRetry: (err, n) => warnings.push(`Pokušaj ${n} nije uspio (${(err as Error).message}) — ponavljam.`) },
    );
    const run = await ctx.repo.update("stage_runs", runId, {
      status: "succeeded", mode: result.mode, provider: result.provider, model: result.model, output: result.output, attempts, promptIds, warnings: [...new Set(warnings)], finishedAt: nowIso(),
    });
    await setStage(ctx, campaignId, stage, { status: "done", error: null, approvedAt: null, approvedBy: null }, (stages) => {
      for (const d of downstreamOf(stage)) {
        const s = stages[d];
        if (s && (s.status === "done" || s.status === "approved")) stages[d] = { ...s, status: "stale", updatedAt: nowIso() };
      }
    });
    return run;
  } catch (err) {
    const message = (err as Error).message || "Nepoznata greška";
    await ctx.repo.update("stage_runs", runId, { status: "failed", error: message, promptIds, warnings: [...new Set(warnings)], finishedAt: nowIso() });
    await setStage(ctx, campaignId, stage, { status: "failed", error: message });
    throw err instanceof AppError ? err : new AppError(message, 502, "stage_failed");
  }
}

/** Human approval of a stage's result. */
export async function approveStage(ctx: AppContext, campaignId: string, stage: StageKey, reviewer: string, note = "") {
  const bundle = await loadCampaignBundle(ctx, campaignId);
  const st = stageState(bundle.campaign, stage);
  if (st.status !== "done" && st.status !== "stale") throw new AppError("Fazu je moguće odobriti tek kad je uspješno izvršena.", 409);
  if (!reviewer.trim()) throw new AppError("Upiši ime odobravatelja.", 422);
  await ctx.repo.insert("approvals", { id: newId(), campaignId, targetType: "stage", targetId: stage, decision: "approved", reviewer, role: "", note, createdAt: nowIso() });
  return setStage(ctx, campaignId, stage, { status: "approved", approvedBy: reviewer, approvedAt: nowIso() });
}

/** Mark stages that depend on edited content as stale (called after manual edits). */
export async function markStale(ctx: AppContext, campaignId: string, from: StageKey) {
  const c = await ctx.repo.get("campaigns", campaignId);
  if (!c) return;
  const stages = { ...c.stages };
  let changed = false;
  for (const d of downstreamOf(from)) {
    const s = stages[d];
    if (s && (s.status === "done" || s.status === "approved")) {
      stages[d] = { ...s, status: "stale", updatedAt: nowIso() };
      changed = true;
    }
  }
  if (changed) await ctx.repo.update("campaigns", campaignId, { stages, updatedAt: nowIso() });
}
