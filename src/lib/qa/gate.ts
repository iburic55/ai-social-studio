import type { Approval, Campaign, ContentConcept, QualityCheck } from "@/lib/domain/schemas";
import { checkKey } from "./checks";

/** Apply manual overrides: the newest manual check with `supersedes = key` replaces the auto/AI check. */
export function effectiveChecks(checks: QualityCheck[]): (QualityCheck & { overriddenBy?: QualityCheck })[] {
  const manual = checks.filter((c) => c.origin === "manual").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const byKey = new Map<string, QualityCheck>();
  for (const m of manual) if (m.supersedes) byKey.set(m.supersedes, m);
  return checks
    .filter((c) => c.origin !== "manual")
    .map((c) => {
      const o = byKey.get(checkKey(c));
      return o ? { ...c, status: o.status, overriddenBy: o } : c;
    });
}

export type GateResult = {
  canPublish: boolean;
  blockers: string[];
  warnings: string[];
  counts: { PASS: number; FAIL: number; HUMAN_REVIEW: number; total: number };
};

/**
 * "Ready to Publish" gate. Blocks on:
 *  - any FAIL or HUMAN_REVIEW of critical/major severity (incl. unverified critical claims),
 *  - QA not run after the latest content change,
 *  - any non-rejected concept not approved,
 *  - no campaign-level approval by a named reviewer,
 *  - demo campaigns (content not approved by the brand).
 */
export function evaluateGate(campaign: Campaign, concepts: ContentConcept[], checks: QualityCheck[], approvals: Approval[]): GateResult {
  const eff = effectiveChecks(checks);
  const counts = { PASS: 0, FAIL: 0, HUMAN_REVIEW: 0, total: eff.length };
  eff.forEach((c) => counts[c.status]++);
  const blockers: string[] = [];
  const warnings: string[] = [];

  const qa = campaign.stages.qa;
  if (!qa || (qa.status !== "done" && qa.status !== "approved")) blockers.push(qa?.status === "stale" ? "QA nije ponovno pokrenut nakon zadnje izmjene sadržaja." : "QA provjera nije pokrenuta.");
  if (!eff.length && qa?.status === "done") blockers.push("QA nema rezultata.");

  for (const c of eff) {
    const tag = `[${c.category}] ${c.label}`;
    if (c.status === "FAIL" && c.severity !== "minor") blockers.push(`FAIL ${tag}: ${c.details}`);
    else if (c.status === "HUMAN_REVIEW" && c.severity !== "minor") blockers.push(`HUMAN REVIEW (${c.severity}) ${tag}`);
    else if (c.status !== "PASS") warnings.push(`${c.status} ${tag}`);
  }

  const active = concepts.filter((c) => c.status !== "rejected");
  if (!active.length) blockers.push("Nema aktivnih koncepata.");
  const unapproved = active.filter((c) => c.status !== "approved");
  if (unapproved.length) blockers.push(`Neodobreni koncepti: ${unapproved.map((c) => c.title).join(", ")}`);

  const campaignApprovals = approvals.filter((a) => a.targetType === "campaign" && a.targetId === campaign.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const last = campaignApprovals.at(-1);
  if (!last || last.decision !== "approved") blockers.push("Kampanja nema završno odobrenje imenovane odgovorne osobe.");

  if (campaign.isDemo) blockers.push("Demonstracijski sadržaj — nije odobren od brenda i ne smije se označiti kao spreman za objavu.");

  return { canPublish: blockers.length === 0, blockers: [...new Set(blockers)], warnings, counts };
}
