"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Clock, Loader2, Timer, XCircle } from "lucide-react";
import type { StageKey } from "@/lib/domain/schemas";
import { cx } from "@/components/ui";
import type { WS } from "./context";

export type ProgressSnapshot = {
  serverNow: string;
  stages: Record<string, string>;
  concepts: number;
  runs: { id: string; stage: string; status: "running" | "succeeded" | "failed"; provider: string; startedAt: string; finishedAt: string | null; attempts: number; error: string }[];
  prompts: { createdAt: string; templateId: string }[];
  captions: string[];
  images: string[];
  slides: string[];
};

export type AutoPlan = { stages: StageKey[]; startedAt: number; log: { stage: StageKey; ms: number; ok: boolean }[] };

/** Poll the lightweight progress endpoint while something is running. */
export function useProgress(campaignId: string, active: boolean) {
  const [snap, setSnap] = useState<ProgressSnapshot | null>(null);
  const [skew, setSkew] = useState(0);
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const tick = async () => {
      try {
        const t0 = Date.now();
        const r = await fetch(`/api/campaigns/${campaignId}/progress`, { cache: "no-store" });
        if (r.ok) {
          const j = (await r.json()) as ProgressSnapshot;
          if (!stop) {
            setSnap(j);
            setSkew(Date.parse(j.serverNow) - (t0 + (Date.now() - t0) / 2));
          }
        }
      } catch {
        /* keep last snapshot */
      }
    };
    tick();
    const h = setInterval(tick, 2500);
    return () => {
      stop = true;
      clearInterval(h);
    };
  }, [campaignId, active]);
  return { snap, skew };
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, [active]);
  return now;
}

export const fmt = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Typical duration of one AI call per provider (free tiers are paced). */
function perCall(provider: string, kind: "text" | "image") {
  if (kind === "image") return ({ pollinations: 75_000, openai: 35_000, mock: 800 } as Record<string, number>)[provider] ?? 60_000;
  return ({ pollinations: 48_000, gemini: 9_000, groq: 5_000, anthropic: 45_000, mock: 300 } as Record<string, number>)[provider] ?? 30_000;
}

type Est = { totalItems: number; label: (n: number) => string; perItem: number; base: number };
function estimateFor(stage: StageKey, data: WS, concepts: number): Est {
  const t = data.providers.text.provider;
  const i = data.providers.image.provider;
  const n = Math.max(1, concepts || data.concepts.length || 3);
  const slides = Math.max(1, data.slides.length || n * 4);
  switch (stage) {
    case "brand_research":
      return { totalItems: 1, label: () => "AI analiza brenda", perItem: perCall(t, "text"), base: 4_000 };
    case "strategy":
      return { totalItems: 1, label: () => "AI osmišljava 3 koncepta", perItem: perCall(t, "text"), base: 1_000 };
    case "copywriting":
      return { totalItems: n, label: (k) => `caption ${Math.min(k + 1, n)}/${n}`, perItem: perCall(t, "text"), base: 1_000 };
    case "image_generation":
      return { totalItems: n, label: (k) => `pozadina ${Math.min(k + 1, n)}/${n}`, perItem: perCall(i, "image"), base: 1_000 };
    case "carousel":
      return { totalItems: slides, label: () => "slaganje slajdova", perItem: 700, base: 2_000 };
    case "qa":
      return { totalItems: data.providers.text.live ? n : 1, label: (k) => (data.providers.text.live ? `AI pregled ${Math.min(k + 1, n)}/${n}` : "provjere pravila"), perItem: data.providers.text.live ? perCall(t, "text") : 6_000, base: 8_000 };
    case "export":
      return { totalItems: 1, label: () => "ZIP, PDF, PNG", perItem: 15_000, base: 0 };
    default:
      return { totalItems: 1, label: () => "obrada", perItem: 3_000, base: 0 };
  }
}

/** Live state of one running stage: real sub-steps from the server + time-based estimate. */
export function stageProgress(stage: StageKey, data: WS, snap: ProgressSnapshot | null, now: number, fallbackStart: number) {
  const run = snap?.runs.find((r) => r.stage === stage && r.status === "running");
  const start = run ? Date.parse(run.startedAt) : fallbackStart;
  const elapsed = Math.max(0, now - start);
  const est = estimateFor(stage, data, snap?.concepts ?? 0);
  const after = (ts: string) => Date.parse(ts) >= start - 500;
  let done = 0;
  if (snap) {
    if (stage === "copywriting") done = snap.captions.filter(after).length;
    else if (stage === "image_generation") done = snap.images.filter(after).length;
    else if (stage === "qa") done = data.providers.text.live ? Math.max(0, snap.prompts.filter((p) => p.templateId === "qa_review" && after(p.createdAt)).length - 1) : 0;
    else if (stage === "carousel") done = snap.slides.filter(after).length;
  }
  done = Math.min(done, est.totalItems);
  // history: average of previous successful runs of this stage
  const hist = (snap?.runs ?? []).filter((r) => r.stage === stage && r.status === "succeeded" && r.finishedAt).map((r) => Date.parse(r.finishedAt!) - Date.parse(r.startedAt));
  const histAvg = hist.length ? hist.reduce((a, b) => a + b, 0) / hist.length : 0;
  const expected = Math.max(histAvg || est.base + est.perItem * est.totalItems, 1000);
  const timeFrac = Math.min(0.95, elapsed / expected);
  const itemFrac = (done / est.totalItems) * 0.97;
  const frac = Math.max(timeFrac, itemFrac);
  // ETA from item rate if we have real progress, else from the expectation
  const eta = done > 0 && done < est.totalItems ? (elapsed / done) * (est.totalItems - done) : Math.max(0, expected - elapsed);
  return { frac, elapsed, eta: frac >= 0.95 && elapsed > expected ? null : eta, detail: est.label(done), done, total: est.totalItems, attempts: run?.attempts ?? 1, expected };
}

function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cx("h-2 overflow-hidden rounded-full bg-raised", className)}>
      <div className="h-full rounded-full bg-gradient-to-r from-lime/70 to-lime transition-[width] duration-500" style={{ width: `${Math.round(Math.min(1, Math.max(0.02, value)) * 100)}%` }} />
    </div>
  );
}

const LABEL = (data: WS, k: string) => data.stages.find((s) => s.key === k)?.label ?? k;

export function LiveProgress({ data, running, plan }: { data: WS; running: Set<string>; plan: AutoPlan | null }) {
  const runningStages = useMemo(() => data.stages.map((s) => s.key as StageKey).filter((k) => running.has(k)), [data.stages, running]);
  const active = runningStages.length > 0 || Boolean(plan);
  const { snap, skew } = useProgress(data.campaign.id, active);
  const now = useNow(active) + skew;
  const starts = useRef(new Map<string, number>());
  for (const s of runningStages) if (!starts.current.has(s)) starts.current.set(s, Date.now() + skew);
  for (const k of [...starts.current.keys()]) if (!runningStages.includes(k as StageKey)) starts.current.delete(k);
  if (!active) return null;

  const current = runningStages[0];
  const sp = current ? stageProgress(current, data, snap, now, starts.current.get(current) ?? now) : null;

  // overall autopilot progress
  let overall: { frac: number; eta: number | null; idx: number; total: number } | null = null;
  if (plan) {
    const total = plan.stages.length;
    const idx = Math.min(plan.log.length, total);
    const remainingAfterCurrent = plan.stages.slice(idx + 1).reduce((acc, k) => {
      const est = estimateFor(k, data, snap?.concepts ?? 0);
      return acc + est.base + est.perItem * est.totalItems;
    }, 0);
    overall = { frac: (idx + (sp?.frac ?? 0)) / total, eta: (sp?.eta ?? 0) + remainingAfterCurrent, idx, total };
  }

  return (
    <div className="rise rounded-2xl border border-info/30 bg-info/[0.05] p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Loader2 className="size-5 animate-spin text-info" />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-info">{plan ? `Autopilot · faza ${Math.min((overall?.idx ?? 0) + 1, overall?.total ?? 1)}/${overall?.total}` : "U tijeku"}</div>
          <div className="font-display text-[16px] font-semibold">
            {current ? LABEL(data, current) : "Priprema…"} {sp && <span className="font-sans text-[13px] font-normal text-muted">· {sp.detail}</span>}
          </div>
        </div>
        {sp && (
          <div className="flex items-center gap-4 text-[12.5px] tabular-nums">
            <span className="flex items-center gap-1.5 text-muted" title="Proteklo vrijeme">
              <Timer className="size-4" /> {fmt(sp.elapsed)}
            </span>
            <span className="flex items-center gap-1.5 text-muted" title="Procjena do kraja faze">
              <Clock className="size-4" /> {sp.eta == null ? "još malo…" : `~${fmt(sp.eta)}`}
            </span>
            <span className="font-display text-[20px] font-semibold text-fg">{Math.round(sp.frac * 100)}%</span>
          </div>
        )}
      </div>
      {sp && <Bar value={sp.frac} className="mt-3" />}
      {sp && sp.attempts > 1 && <p className="mt-2 text-[12px] text-review">Pokušaj {sp.attempts} — besplatni servis je bio zauzet, automatski ponavljam.</p>}
      {plan && overall && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="mb-1.5 flex items-center justify-between text-[12px] text-muted tabular-nums">
            <span>Ukupno: {Math.round(overall.frac * 100)}% · proteklo {fmt(now - plan.startedAt - skew)}</span>
            <span>preostalo ~{fmt(overall.eta ?? 0)}</span>
          </div>
          <Bar value={overall.frac} />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {plan.stages.map((k, i) => {
              const log = plan.log.find((l) => l.stage === k);
              const isCur = k === current;
              return (
                <span
                  key={k}
                  className={cx(
                    "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px]",
                    log?.ok ? "border-pass/30 bg-pass/10 text-pass" : log ? "border-fail/30 bg-fail/10 text-fail" : isCur ? "border-info/40 bg-info/10 text-info" : "border-line text-subtle",
                  )}
                >
                  {log?.ok ? <CheckCircle2 className="size-3" /> : log ? <XCircle className="size-3" /> : isCur ? <Loader2 className="size-3 animate-spin" /> : <span className="tabular-nums">{i + 1}</span>}
                  {LABEL(data, k)}
                  {log && <span className="tabular-nums opacity-80">{fmt(log.ms)}</span>}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
