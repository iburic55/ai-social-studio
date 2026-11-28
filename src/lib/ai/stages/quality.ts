import type { CarouselSlide, QualityCheck } from "@/lib/domain/schemas";
import { AIQAOutput } from "@/lib/ai/schemas";
import { qaPrompt } from "@/lib/ai/prompts";
import { runChecks, type CheckDraft, type QAGroup, type SlideRender } from "@/lib/qa/checks";
import { evaluateGate } from "@/lib/qa/gate";
import { renderSlideFull } from "@/lib/services/render-slide";
import { campaignZip } from "@/lib/export/build";
import { AppError } from "@/lib/util/errors";
import { newId, nowIso } from "@/lib/util/ids";
import type { StageContext, StageHandler } from "./types";

export function slideRenderer(s: Pick<StageContext, "ctx" | "bundle">) {
  const cache = new Map<string, Promise<SlideRender>>();
  return (slide: CarouselSlide) => {
    const key = `${slide.id}:${slide.version}`;
    if (!cache.has(key)) {
      const total = s.bundle.slides.filter((x) => x.conceptId === slide.conceptId && x.format === slide.format).length;
      cache.set(key, renderSlideFull(s.ctx, { slide, brand: s.bundle.brand, campaign: s.bundle.campaign, assets: s.bundle.assets, images: s.bundle.images, total }));
    }
    return cache.get(key)!;
  };
}

async function persistChecks(s: StageContext, drafts: CheckDraft[], origin: "auto" | "ai", replace: (c: QualityCheck) => boolean) {
  const old = s.bundle.checks.filter((c) => c.origin !== "manual" && replace(c));
  for (const o of old) await s.ctx.repo.remove("quality_checks", o.id);
  const rows: QualityCheck[] = drafts.map((d) => ({ ...d, id: newId(), campaignId: s.bundle.campaign.id, origin, supersedes: null, reviewer: null, runId: s.runId, createdAt: nowIso() }));
  await s.ctx.repo.insertMany("quality_checks", rows);
  return rows;
}

function bundleForQA(s: StageContext) {
  const render = slideRenderer(s);
  return {
    campaign: s.bundle.campaign,
    brand: s.bundle.brand,
    concepts: s.bundle.concepts,
    captions: s.bundle.latestCaptions,
    slides: s.bundle.slides,
    products: s.bundle.products,
    assets: s.bundle.assets,
    sources: s.bundle.sources,
    images: s.bundle.images,
    render,
  };
}

/* ───────────── 8. Brand consistency ───────────── */

export const brandConsistencyStage: StageHandler = async (s) => {
  const drafts = await runChecks(bundleForQA(s), ["brand"]);
  const rows = await persistChecks(s, drafts, "auto", (c) => c.category === "brand_consistency");
  const counts = { PASS: 0, FAIL: 0, HUMAN_REVIEW: 0 };
  rows.forEach((r) => counts[r.status]++);
  return { output: { counts, checks: rows.length }, mode: "deterministic", provider: "rules", model: "brand-rules-v1" };
};

/* ───────────── 9. QA ───────────── */

export const qaStage: StageHandler = async (s) => {
  const { ctx, bundle, providers, recordPrompt } = s;
  if (!bundle.slides.length) throw new AppError("Nema slajdova za QA — pokreni Carousel fazu.", 422);
  const groups: QAGroup[] = ["brand", "content", "visual"];
  const drafts = await runChecks(bundleForQA(s), groups);
  const autoRows = await persistChecks(s, drafts, "auto", () => true);
  let aiRows: QualityCheck[] = [];
  let model = "qa-rules-v1";
  if (providers.text.mode === "live") {
    const aiDrafts: CheckDraft[] = [];
    for (const c of bundle.concepts.filter((x) => x.status !== "rejected")) {
      const cap = bundle.latestCaptions.get(c.id)?.text ?? "";
      const texts = bundle.slides.filter((x) => x.conceptId === c.id && x.format === (bundle.campaign.brief.formats[0] ?? "feed")).map((x) => [x.kicker, x.headline, x.body, x.ctaText].filter(Boolean).join(" — "));
      const prompt = qaPrompt(bundle.brand, c, cap, texts);
      await recordPrompt({ ...prompt, provider: providers.text.name, model: providers.text.model, conceptId: c.id });
      const r = await providers.text.generate({ ...prompt, schema: AIQAOutput, mock: () => ({ issues: [] }) });
      model = r.model;
      // AI may only raise issues; it can never mark anything as PASS.
      r.data.issues.forEach((i, n) => aiDrafts.push({ category: i.category, label: `AI #${n + 1}: ${i.text.slice(0, 70)}`, status: "HUMAN_REVIEW", severity: i.severity, details: `${i.text}${i.suggestion ? ` → Prijedlog: ${i.suggestion}` : ""}`, evidence: [], conceptId: c.id, slideId: null }));
    }
    aiRows = await persistChecks(s, aiDrafts, "ai", (c) => c.origin === "ai");
  }
  const all = [...autoRows, ...aiRows, ...bundle.checks.filter((c) => c.origin === "manual")];
  // gate is evaluated as if QA is done (this run is about to complete)
  const gate = evaluateGate({ ...bundle.campaign, stages: { ...bundle.campaign.stages, qa: { ...(bundle.campaign.stages.qa ?? {}), status: "done", lastRunId: s.runId, approvedAt: null, approvedBy: null, error: null, updatedAt: nowIso() } } }, bundle.concepts, all, bundle.approvals);
  await ctx.repo.update("campaigns", bundle.campaign.id, { status: bundle.campaign.isDemo ? "demo_ready" : "in_review", updatedAt: nowIso() });
  return {
    output: { counts: gate.counts, canPublish: gate.canPublish, blockers: gate.blockers.length, aiReview: providers.text.mode === "live" ? "izvršen" : "preskočen (MOCK — nema ANTHROPIC_API_KEY)" },
    mode: providers.text.mode === "live" ? "live" : "deterministic",
    provider: providers.text.mode === "live" ? `rules+${providers.text.name}` : "rules",
    model,
  };
};

/* ───────────── 10. Export ───────────── */

export const exportStage: StageHandler = async (s) => {
  const { ctx, bundle } = s;
  const gate = evaluateGate(bundle.campaign, bundle.concepts, bundle.checks, bundle.approvals);
  const render = slideRenderer(s);
  const zip = await campaignZip(bundle, gate, async (slide) => (await render(slide)).png);
  const id = newId();
  const fileName = `${bundle.campaign.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-${new Date().toISOString().slice(0, 10)}.zip`;
  await ctx.storage.put(`${ctx.user.id}/campaigns/${bundle.campaign.id}/exports/${id}.zip`, zip, "application/zip");
  await ctx.repo.insert("exports", { id, campaignId: bundle.campaign.id, kind: "zip", fileName, sizeBytes: zip.length, createdBy: ctx.user.name || ctx.user.email, createdAt: nowIso() });
  return { output: { exportId: id, fileName, sizeBytes: zip.length, canPublish: gate.canPublish }, mode: "deterministic", provider: "exporter", model: "zip-v1" };
};
