import { describe, expect, it } from "vitest";
import type { Approval, Campaign, ContentConcept, Product, QualityCheck } from "@/lib/domain/schemas";
import { extractClaims, verifyClaims } from "@/lib/qa/claims";
import { evaluateGate, effectiveChecks } from "@/lib/qa/gate";
import { checkKey } from "@/lib/qa/checks";
import { spellCheck, typographyIssues } from "@/lib/qa/spell";
import { contrastRatio, luminance } from "@/lib/qa/contrast";
import { researchProductFromHtml } from "@/lib/research/product";
import { productHtml } from "./helpers";

const now = "2026-11-28T10:00:00.000Z";
const product = (): Product => {
  const r = researchProductFromHtml(productHtml(), "src-1", new Date().toISOString())!;
  const { faq: _f, warnings: _w, ...fields } = r;
  return { ...fields, id: "p1", brandId: "b1", url: "http://x/product", researchStatus: "researched", researchedAt: now, sourceIds: ["src-1"], createdAt: now, updatedAt: now };
};

describe("claims verification", () => {
  it("FAILs prohibited health claims", () => {
    const v = verifyClaims(extractClaims("Ovaj protein garantira rezultate i liječi umor."), [product()]);
    expect(v[0].status).toBe("FAIL");
    expect(v[0].severity).toBe("critical");
  });
  it("PASSes numbers found in official product data", () => {
    const v = verifyClaims(extractClaims("Jedna mjerica je 30 g, pomiješaj s 250 ml vode."), [product()]);
    expect(v[0].status).toBe("PASS");
    expect(v[0].evidence.join(" ")).toMatch(/30 g/);
  });
  it("requires human review for numbers not present in sources", () => {
    const v = verifyClaims(extractClaims("Svaka porcija ima 35 g proteina."), [product()]);
    expect(v[0].status).toBe("HUMAN_REVIEW");
  });
  it("requires human review for values that are part of a source conflict", () => {
    const v = verifyClaims(extractClaims("Porcija daje 21 g proteina."), [product()]);
    expect(v[0].status).toBe("HUMAN_REVIEW");
    expect(v[0].details).toMatch(/konflikt/);
  });
  it("FAILs prices that do not match a checked price and flags matching prices for re-check", () => {
    expect(verifyClaims(extractClaims("Sada samo 19,90 € uz popust."), [product()])[0].status).toBe("FAIL");
    const ok = verifyClaims(extractClaims("Cijena 29.90 € u webshopu."), [product()])[0];
    expect(ok.status).toBe("HUMAN_REVIEW");
  });
  it("does not treat motivational sentences without a product as performance claims", () => {
    expect(extractClaims("Snaga se ne gradi u jednom treningu, nego u svakom sljedećem.")).toHaveLength(0);
    expect(extractClaims("Ovaj kreatin povećava snagu i izvedbu.")[0]?.kind).toBe("performance");
  });
});

describe("spelling & typography", () => {
  it("accepts correct Croatian and domain words, flags typos", async () => {
    expect(await spellCheck("Spremi objavu za sljedeću kupnju. Kreatin monohidrat, 250 ml vode.")).toEqual([]);
    const issues = await spellCheck("Spremi objavu za sljedeću kupnjuu.");
    expect(issues.map((i) => i.word)).toContain("kupnjuu");
  });
  it("finds typographic problems", () => {
    expect(typographyIssues("Dvostruki  razmak !!")).toEqual(expect.arrayContaining(["Dvostruki razmak", "Ponovljeni uskličnici/upitnici"]));
  });
});

describe("contrast", () => {
  it("computes WCAG ratios", () => {
    expect(contrastRatio(luminance(255, 255, 255), luminance(0, 0, 0))).toBeCloseTo(21, 0);
    expect(contrastRatio(luminance(119, 119, 119), luminance(255, 255, 255))).toBeGreaterThan(4.4);
  });
});

describe("publish gate", () => {
  const campaign = (over: Partial<Campaign> = {}): Campaign => ({
    id: "c1", brandId: "b1", ownerId: "u", name: "C", brief: { objective: "", audience: "", market: "", insight: "", constraints: "", tone: "", formats: ["feed"], visualStyle: "editorial-dark", references: [] },
    productIds: [], status: "in_review", stages: { qa: { status: "done", lastRunId: "r", approvedBy: null, approvedAt: null, error: null, updatedAt: now } }, isDemo: false, demoDisclaimer: "", createdAt: now, updatedAt: now, ...over,
  });
  const concept = (status: ContentConcept["status"]): ContentConcept => ({
    id: "k1", campaignId: "c1", order: 0, title: "K", marketingObjective: "", targetAudience: "", funnelStage: "awareness", creativeConcept: "", brandFit: "", hook: "", keyMessage: "", format: "single", cta: "x", hashtags: [], kpi: "", visualConcept: "", productIds: [], claims: [], status, approvedBy: null, approvedAt: null, scheduledAt: null, origin: "mock", version: 1, createdAt: now, updatedAt: now,
  });
  const check = (status: QualityCheck["status"], severity: QualityCheck["severity"], extra: Partial<QualityCheck> = {}): QualityCheck => ({
    id: Math.random().toString(), campaignId: "c1", conceptId: "k1", slideId: null, category: "claims", label: "Tvrdnja #1", status, severity, details: "", evidence: [], origin: "auto", supersedes: null, reviewer: null, runId: "r", createdAt: now, ...extra,
  });
  const approval: Approval = { id: "a", campaignId: "c1", targetType: "campaign", targetId: "c1", decision: "approved", reviewer: "Ana", role: "", note: "", createdAt: now };

  it("blocks on unverified critical claims", () => {
    const g = evaluateGate(campaign(), [concept("approved")], [check("HUMAN_REVIEW", "critical")], [approval]);
    expect(g.canPublish).toBe(false);
    expect(g.blockers.join()).toMatch(/HUMAN REVIEW \(critical\)/);
  });
  it("allows publishing when everything passed, concepts approved and campaign approved", () => {
    const g = evaluateGate(campaign(), [concept("approved")], [check("PASS", "critical"), check("HUMAN_REVIEW", "minor")], [approval]);
    expect(g.canPublish).toBe(true);
    expect(g.warnings).toHaveLength(1);
  });
  it("manual review overrides the automatic result", () => {
    const auto = check("HUMAN_REVIEW", "critical");
    const manual = check("PASS", "critical", { origin: "manual", supersedes: checkKey(auto), reviewer: "Ana", createdAt: "2026-11-28T11:00:00Z" });
    expect(effectiveChecks([auto, manual])[0].status).toBe("PASS");
    expect(evaluateGate(campaign(), [concept("approved")], [auto, manual], [approval]).canPublish).toBe(true);
  });
  it("blocks demo campaigns, stale QA, unapproved concepts and missing approval", () => {
    expect(evaluateGate(campaign({ isDemo: true }), [concept("approved")], [check("PASS", "critical")], [approval]).canPublish).toBe(false);
    const stale = campaign({ stages: { qa: { status: "stale", lastRunId: "r", approvedBy: null, approvedAt: null, error: null, updatedAt: now } } });
    expect(evaluateGate(stale, [concept("approved")], [check("PASS", "critical")], [approval]).blockers.join()).toMatch(/QA nije ponovno/);
    expect(evaluateGate(campaign(), [concept("draft")], [check("PASS", "critical")], [approval]).canPublish).toBe(false);
    expect(evaluateGate(campaign(), [concept("approved")], [check("PASS", "critical")], []).canPublish).toBe(false);
  });
});
