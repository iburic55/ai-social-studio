"use client";
import { useFeature } from "../features";
import { LiveProgress, fmt, type AutoPlan } from "./progress";
import { CampaignActions } from "@/components/entity-actions";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronLeft, CircleDashed, Clock, Command, Compass, Lightbulb, Loader2, Palette, Play, Rocket, Search, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import type { StageKey } from "@/lib/domain/schemas";
import { StatusLabel } from "@/components/page";
import { api, Badge, Button, Input, ModeBadge, Notice, cx, useReviewer, useToast } from "@/components/ui";
import { WorkspaceProvider, useWS, type WS } from "./context";
import { BrandResearchPanel, BriefPanel, CopyPanel, ImagesPanel, ProductsPanel, StrategyPanel } from "./panels";
import { StudioPanel } from "./studio";
import { QAPanel } from "./qa";
import { ExportPanel } from "./export";
import { HistoryPanel } from "./history";

export function Workspace({ id, initial }: { id: string; initial: WS }) {
  return (
    <WorkspaceProvider id={id} initial={initial}>
      <Inner />
    </WorkspaceProvider>
  );
}

/* ───────── journey: 10 technical stages grouped into 4 human steps ───────── */
export const JOURNEY: { key: string; title: string; verb: string; icon: typeof Compass; stages: StageKey[] }[] = [
  { key: "understand", title: "Razumij", verb: "Brief, brend i proizvodi", icon: Compass, stages: ["briefing", "brand_research", "product_research"] },
  { key: "ideate", title: "Osmisli", verb: "Koncepti i copy", icon: Lightbulb, stages: ["strategy", "copywriting"] },
  { key: "create", title: "Kreiraj", verb: "Vizuali i karuseli", icon: Palette, stages: ["image_generation", "carousel"] },
  { key: "ship", title: "Provjeri i isporuči", verb: "QA, odobrenje, export", icon: Rocket, stages: ["brand_consistency", "qa", "export"] },
];
const SHORT: Record<StageKey, string> = {
  briefing: "Brief", brand_research: "Brend", product_research: "Proizvodi", strategy: "Koncepti", copywriting: "Copy",
  image_generation: "Pozadine", carousel: "Creative Studio", brand_consistency: "Brand check", qa: "QA", export: "Export",
};
const ICON: Record<string, React.ReactNode> = {
  idle: <CircleDashed className="size-3.5 text-subtle" />,
  running: <Loader2 className="size-3.5 animate-spin text-info" />,
  done: <CheckCircle2 className="size-3.5 text-lime" />,
  approved: <ShieldCheck className="size-3.5 text-pass" />,
  failed: <XCircle className="size-3.5 text-fail" />,
  stale: <Clock className="size-3.5 text-review" />,
};
const isDone = (s: string) => s === "done" || s === "approved";

type NextAction = { title: string; hint: string; cta: string; stage: StageKey; run?: boolean };

function nextAction(d: WS): NextAction {
  const first = d.stages.find((s) => !isDone(s.state.status) && s.key !== "export");
  if (first) {
    const failed = first.state.status === "failed";
    const stale = first.state.status === "stale";
    return {
      title: failed ? `Popravi fazu „${first.label}”` : stale ? `Osvježi „${first.label}”` : `Pokreni „${first.label}”`,
      hint: failed ? first.state.error ?? "Faza nije uspjela." : stale ? "Ulazi su se promijenili nakon zadnjeg izvođenja." : first.description,
      cta: failed ? "Pokušaj ponovno" : stale ? "Osvježi" : "Pokreni",
      stage: first.key as StageKey,
      run: true,
    };
  }
  const unapproved = d.concepts.filter((c) => c.status === "draft");
  if (unapproved.length) return { title: `Odobri ${unapproved.length === 1 ? "koncept" : `${unapproved.length} koncepta`}`, hint: "Svaki koncept treba ljudsko odobrenje prije objave.", cta: "Idi na koncepte", stage: "strategy" };
  const open = d.checks.filter((c) => c.status !== "PASS" && c.severity !== "minor").length;
  if (open) return { title: `${open} provjera čeka tvoju odluku`, hint: "Pregledaj packshotove, vizuale i tvrdnje, a zatim zabilježi odluku s obrazloženjem.", cta: "Otvori QA", stage: "qa" };
  if (!d.gate.canPublish) return { title: "Završno odobrenje", hint: d.gate.blockers[0] ?? "", cta: "Otvori QA", stage: "qa" };
  return { title: "Spremno za isporuku", hint: "Sve provjere su riješene. Izvezi paket kampanje.", cta: "Export", stage: "export" };
}

function Ring({ value, label, sub }: { value: number; label: string; sub: string }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-2.5">
      <svg width="46" height="46" viewBox="0 0 46 46" className="-rotate-90" aria-hidden>
        <circle cx="23" cy="23" r={r} fill="none" stroke="var(--color-raised)" strokeWidth="5" />
        <circle cx="23" cy="23" r={r} fill="none" stroke="var(--color-lime)" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} style={{ transition: "stroke-dashoffset .6s" }} />
      </svg>
      <div className="leading-tight">
        <div className="font-display text-[17px] font-bold tabular-nums">{label}</div>
        <div className="text-[11px] text-subtle">{sub}</div>
      </div>
    </div>
  );
}

function Inner() {
  const { data, run, running } = useWS();
  const [active, setActive] = useState<StageKey | "history">(() => (data.slides.length ? "carousel" : ((data.stages.find((s) => !isDone(s.state.status))?.key as StageKey) ?? "briefing")));
  const [palette, setPalette] = useState(false);
  const [auto, setAuto] = useState(false);
  const [plan, setPlan] = useState<AutoPlan | null>(null);
  const toast = useToast();
  const done = data.stages.filter((s) => isDone(s.state.status)).length;
  const readiness = data.gate.counts.total ? Math.round((data.gate.counts.PASS / data.gate.counts.total) * 100) : 0;
  const na = nextAction(data);
  const step = JOURNEY.find((j) => active !== "history" && j.stages.includes(active));

  const autopilot = useCallback(async () => {
    setAuto(true);
    // runs every remaining stage in dependency order; stops at the first failure
    const todo = data.stages.map((x) => x.key as StageKey).filter((k) => k !== "export" && !isDone(data.stages.find((x) => x.key === k)!.state.status));
    const p: AutoPlan = { stages: todo, startedAt: Date.now(), log: [] };
    setPlan({ ...p });
    try {
      for (const s of todo) {
        setActive(s);
        const t = Date.now();
        const ok = await run(s, s === "brand_research" || s === "product_research" ? { force: true } : {});
        p.log.push({ stage: s, ms: Date.now() - t, ok });
        setPlan({ ...p, log: [...p.log] });
        if (!ok) return;
      }
      toast(`Autopilot je završio za ${fmt(Date.now() - p.startedAt)}. Pregledaj vizuale i riješi odluke u QA-u.`);
      setActive("carousel");
    } finally {
      setAuto(false);
      setTimeout(() => setPlan(null), 4000);
    }
  }, [data.stages, run, toast]);

  // started from the AI assistant: /campaigns/<id>?autopilot=1
  useEffect(() => {
    if (typeof window === "undefined") return;
    const u = new URL(window.location.href);
    if (u.searchParams.get("autopilot") === "1") {
      u.searchParams.delete("autopilot");
      window.history.replaceState(null, "", u.toString());
      autopilot();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
      if (e.key === "Escape") setPalette(false);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <div className="ambient min-h-screen">
      {/* sticky command bar */}
      <header className="glass relative z-20 border-b border-line lg:sticky lg:top-0 lg:z-30">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-3 lg:px-8">
          <Link href="/" className="grid size-8 place-items-center rounded-lg border border-line-strong text-muted hover:text-fg" aria-label="Natrag na kampanje">
            <ChevronLeft className="size-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-[17px] font-bold tracking-tight">{data.campaign.name}</h1>
              <StatusLabel status={data.campaign.status} />
              <CampaignActions id={data.campaign.id} name={data.campaign.name} slides={data.slides.length} concepts={data.concepts.length} />
              {data.campaign.isDemo && <span title={data.campaign.demoDisclaimer}><Badge tone="info">Demo · nije odobreno</Badge></span>}
            </div>
            <div className="truncate text-[12px] text-muted">
              <Link className="hover:text-lime" href={`/brands/${data.brand.id}`}>{data.brand.name}</Link> · {data.campaign.brief.formats.join(" + ")} · tekst {data.providers.text.live ? `AI (${data.providers.text.provider})` : "mock"} · slike {data.providers.image.live ? `AI (${data.providers.image.provider})` : "proceduralne"}
            </div>
          </div>
          <div className="hidden items-center gap-6 md:flex">
            <Ring value={(done / 10) * 100} label={`${done}/10`} sub="faza gotovo" />
            <Ring value={readiness} label={`${readiness}%`} sub={data.gate.canPublish ? "spremno za objavu" : `${data.gate.blockers.length} blokada`} />
          </div>
          <button onClick={() => setPalette(true)} className="focus-ring flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-ink/60 px-3 text-[13px] text-muted hover:text-fg">
            <Search className="size-3.5" /> <span className="hidden sm:inline">Brze radnje</span> <kbd className="ml-2 hidden sm:flex items-center gap-0.5 rounded border border-line-strong px-1 text-[10.5px]"><Command className="size-2.5" />K</kbd>
          </button>
        </div>

        {/* journey */}
        <div className="grid grid-cols-2 gap-2 px-5 pb-3 lg:grid-cols-4 lg:px-8">
          {JOURNEY.map((j) => {
            const states = j.stages.map((k) => data.stages.find((s) => s.key === k)!.state.status);
            const n = states.filter(isDone).length;
            const current = step?.key === j.key;
            const warn = states.some((s) => s === "failed" || s === "stale");
            return (
              <button
                key={j.key}
                onClick={() => setActive((j.stages.find((k) => !isDone(data.stages.find((s) => s.key === k)!.state.status)) ?? (j.key === "create" ? "carousel" : j.stages[0])) as StageKey)}
                className={cx("focus-ring group relative flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition", current ? "glow-border border-transparent bg-raised" : "border-line bg-panel/60 hover:border-line-strong")}
              >
                <span className={cx("grid size-8 shrink-0 place-items-center rounded-lg", n === j.stages.length ? "bg-lime text-on-accent" : current ? "bg-lime/15 text-lime" : "bg-raised text-muted")}>
                  {n === j.stages.length ? <CheckCircle2 className="size-4" /> : <j.icon className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[14px] font-semibold">{j.title}</span>
                  <span className="block truncate text-[11.5px] text-subtle">{j.verb}</span>
                </span>
                <span className={cx("text-[11px] tabular-nums", warn ? "text-review" : "text-subtle")}>{n}/{j.stages.length}</span>
                <span className="absolute inset-x-3.5 bottom-1 flex gap-0.5">
                  {states.map((s, i) => <span key={i} className={cx("h-[2px] flex-1 rounded-full", isDone(s) ? "bg-lime" : s === "stale" ? "bg-review" : s === "failed" ? "bg-fail" : "bg-line-strong")} />)}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="mx-auto max-w-[1400px] space-y-5 px-5 py-6 lg:px-8">
        {/* next best action */}
        <LiveProgress data={data} running={running} plan={plan} />

        <div className="rise flex flex-col gap-3 rounded-2xl border border-line bg-gradient-to-r from-lime/[0.07] via-panel to-panel p-4 md:flex-row md:items-center">
          <span className="pulse grid size-10 shrink-0 place-items-center rounded-xl bg-lime text-on-accent">
            <Sparkles className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-lime">Sljedeći korak</div>
            <div className="font-display text-[17px] font-semibold">{na.title}</div>
            <div className="truncate text-[13px] text-muted">{na.hint}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.stages.some((s) => !isDone(s.state.status) && s.key !== "export") && (
              <Button loading={auto} icon={<Rocket className="size-4" />} onClick={autopilot}>
                Autopilot: sve preostalo
              </Button>
            )}
            <Button
              variant="primary"
              loading={running.has(na.stage)}
              icon={na.run ? <Play className="size-4" /> : <ArrowRight className="size-4" />}
              onClick={() => {
                setActive(na.stage);
                if (na.run) run(na.stage, na.stage === "brand_research" || na.stage === "product_research" ? { force: true } : {});
              }}
            >
              {na.cta}
            </Button>
          </div>
        </div>

        {/* sub-steps of the current journey step */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(step?.stages ?? []).map((k) => {
            const s = data.stages.find((x) => x.key === k)!;
            return (
              <button key={k} onClick={() => setActive(k)} className={cx("focus-ring flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition", active === k ? "border-lime/40 bg-lime/10 text-fg" : "border-line text-muted hover:text-fg")}>
                {ICON[s.state.status]} {SHORT[k]}
              </button>
            );
          })}
          <button onClick={() => setActive("history")} className={cx("ml-auto rounded-full border px-3 py-1.5 text-[13px]", active === "history" ? "border-lime/40 bg-lime/10" : "border-line text-muted hover:text-fg")}>
            Povijest
          </button>
        </div>

        <section key={active} className="rise min-w-0">{active === "history" ? <HistoryPanel /> : <StagePanel stage={active} />}</section>
      </div>

      {palette && <CommandPalette onClose={() => setPalette(false)} onGo={(s) => { setActive(s); setPalette(false); }} onAutopilot={() => { setPalette(false); autopilot(); }} />}
    </div>
  );
}

/* ───────── ⌘K command palette ───────── */
function CommandPalette({ onClose, onGo, onAutopilot }: { onClose: () => void; onGo: (s: StageKey | "history") => void; onAutopilot: () => void }) {
  const { data, run } = useWS();
  const searchOn = useFeature("search");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const items = useMemo(() => {
    const base: { label: string; hint: string; act: () => void }[] = [
      { label: "Autopilot: pokreni sve preostale faze", hint: "Radnja", act: onAutopilot },
      { label: "Otvori Creative Studio", hint: "Idi", act: () => onGo("carousel") },
      { label: "Otvori QA i blokade objave", hint: "Idi", act: () => onGo("qa") },
      { label: "Preuzmi ZIP kampanje", hint: "Export", act: () => { window.location.href = `/api/campaigns/${data.campaign.id}/export?kind=zip`; onClose(); } },
      { label: "Preuzmi PDF izvještaj", hint: "Export", act: () => { window.location.href = `/api/campaigns/${data.campaign.id}/export?kind=pdf`; onClose(); } },
      ...data.stages.map((s) => ({ label: `Idi na: ${s.label}`, hint: "Faza", act: () => onGo(s.key as StageKey) })),
      ...data.stages.filter((s) => s.key !== "export").map((s) => ({ label: `Pokreni ponovno: ${s.label}`, hint: "Pokreni", act: () => { onGo(s.key as StageKey); run(s.key as StageKey); } })),
      { label: "Povijest izvođenja", hint: "Idi", act: () => onGo("history") },
      ...(searchOn ? [{ label: "Traži u cijeloj aplikaciji (kampanje, objave, brendovi)…", hint: "Pretraga", act: () => { onClose(); window.dispatchEvent(new Event("search:open")); } }] : []),
    ];
    const t = q.trim().toLowerCase();
    return t ? base.filter((i) => i.label.toLowerCase().includes(t)) : base;
  }, [q, data, onGo, onAutopilot, onClose, run, searchOn]);
  useEffect(() => {
    setSel(0);
  }, [q]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-scrim/60 p-4 pt-[12vh] backdrop-blur-sm" onClick={onClose}>
      <div className="rise glass w-full max-w-xl overflow-hidden rounded-2xl border border-line-strong shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="size-4 text-muted" />
          <input
            autoFocus
            id="cmdk"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              if (e.key === "Enter") items[sel]?.act();
            }}
            placeholder="Što želiš napraviti?"
            className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-subtle"
          />
          <kbd className="rounded border border-line-strong px-1.5 text-[10.5px] text-subtle">esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-auto p-2">
          {items.map((i, n) => (
            <li key={i.label}>
              <button onMouseEnter={() => setSel(n)} onClick={i.act} className={cx("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[14px]", n === sel ? "bg-lime/10 text-fg" : "text-muted")}>
                {i.label} <span className="text-[11px] text-subtle">{i.hint}</span>
              </button>
            </li>
          ))}
          {!items.length && <li className="px-3 py-6 text-center text-sm text-subtle">Nema rezultata</li>}
        </ul>
      </div>
    </div>
  );
}

/* ───────── stage panel ───────── */
const PANELS: Record<StageKey, () => React.ReactNode> = {
  briefing: BriefPanel,
  brand_research: BrandResearchPanel,
  product_research: ProductsPanel,
  strategy: StrategyPanel,
  copywriting: CopyPanel,
  image_generation: ImagesPanel,
  carousel: StudioPanel,
  brand_consistency: () => <QAPanel only="brand_consistency" />,
  qa: () => <QAPanel />,
  export: ExportPanel,
};

function StagePanel({ stage }: { stage: StageKey }) {
  const { data, run, running, reload } = useWS();
  const s = data.stages.find((x) => x.key === stage)!;
  const last = data.runs.find((r) => r.id === s.state.lastRunId) ?? data.runs.find((r) => r.stage === stage);
  const missing = s.dependsOn.filter((d) => !["done", "approved", "stale"].includes(data.stages.find((x) => x.key === d)!.state.status));
  const [reviewer, setReviewer] = useReviewer();
  const [approving, setApproving] = useState(false);
  const toast = useToast();
  const isRunning = running.has(stage) || s.state.status === "running";
  const Panel = PANELS[stage];
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-[26px] font-bold tracking-tight">{SHORT[stage]}</h2>
            {ICON[s.state.status]}
            {last && <ModeBadge mode={last.mode} />}
          </div>
          <p className="mt-0.5 max-w-2xl text-[13.5px] text-muted">
            {s.description}
            {last && <span className="text-subtle"> · zadnje izvođenje {new Date(last.startedAt).toLocaleString("hr-HR", { dateStyle: "short", timeStyle: "short" })}{last.model ? ` · ${last.model}` : ""}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {["done", "stale"].includes(s.state.status) && stage !== "export" &&
            (approving ? (
              <>
                <Input autoFocus placeholder="Tvoje ime" value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="h-9 w-40 text-[13px]" />
                <Button size="sm" onClick={async () => {
                  try { await api(`/api/campaigns/${data.campaign.id}/stages/${stage}/approve`, { method: "POST", json: { reviewer } }); toast("Faza odobrena"); setApproving(false); reload(); } catch (e) { toast((e as Error).message, "err"); }
                }}>Potvrdi</Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" icon={<ShieldCheck className="size-3.5" />} onClick={() => setApproving(true)}>Odobri fazu</Button>
            ))}
          {s.state.status === "approved" && <span className="text-[12px] text-pass">Odobrio {s.state.approvedBy}</span>}
          <Button variant={s.state.status === "idle" ? "primary" : "secondary"} loading={isRunning} disabled={missing.length > 0} icon={<Play className="size-4" />} onClick={() => run(stage, stage === "brand_research" || stage === "product_research" ? { force: true } : {})}>
            {s.state.status === "idle" ? "Pokreni" : "Ponovi"}
          </Button>
        </div>
      </div>
      {missing.length > 0 && <Notice tone="warn">Najprije dovrši: {missing.map((m) => SHORT[m as StageKey]).join(", ")}.</Notice>}
      {s.state.status === "stale" && <Notice tone="warn">Ulazi ove faze promijenjeni su nakon zadnjeg izvođenja. Ponovi fazu da rezultati budu usklađeni.</Notice>}
      {s.state.status === "failed" && s.state.error && <Notice tone="danger"><b>Faza nije uspjela:</b> {s.state.error}</Notice>}
      {last && last.warnings.length > 0 && (
        <details className="rounded-xl border border-review/20 bg-review/5 px-4 py-2.5 text-[13px] text-review">
          <summary className="cursor-pointer font-medium">{last.warnings.length} upozorenja zadnjeg izvođenja</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">{last.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </details>
      )}
      <Panel />
    </div>
  );
}
