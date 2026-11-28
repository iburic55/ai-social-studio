"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronLeft, CircleDashed, Clock, Loader2, Play, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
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

const ICON: Record<string, React.ReactNode> = {
  idle: <CircleDashed className="size-4 text-subtle" />,
  running: <Loader2 className="size-4 animate-spin text-info" />,
  done: <CheckCircle2 className="size-4 text-lime" />,
  approved: <ShieldCheck className="size-4 text-pass" />,
  failed: <XCircle className="size-4 text-fail" />,
  stale: <Clock className="size-4 text-review" />,
};
const STATUS_TXT: Record<string, string> = { idle: "Nije pokrenuto", running: "U tijeku", done: "Gotovo", approved: "Odobreno", failed: "Greška", stale: "Zastarjelo" };

function Inner() {
  const { data } = useWS();
  const [active, setActive] = useState<StageKey | "history">(() => {
    const firstOpen = data.stages.find((s) => s.state.status !== "done" && s.state.status !== "approved");
    return (firstOpen?.key as StageKey) ?? "carousel";
  });
  const done = data.stages.filter((s) => ["done", "approved"].includes(s.state.status)).length;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-ink/60 px-5 py-5 backdrop-blur lg:px-8">
        <Link href="/" className="mb-2 inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-fg">
          <ChevronLeft className="size-3.5" /> Kampanje
        </Link>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold tracking-tight">{data.campaign.name}</h1>
              <StatusLabel status={data.campaign.status} />
            </div>
            <div className="mt-1 text-[13px] text-muted">
              <Link className="hover:text-lime" href={`/brands/${data.brand.id}`}>{data.brand.name}</Link> · {data.products.length} proizvoda · formati: {data.campaign.brief.formats.join(", ")} · pipeline {done}/10
            </div>
          </div>
          <GateChip />
        </div>
        {data.campaign.isDemo && (
          <Notice tone="info" className="mt-4">
            <b>Demonstracijski sadržaj.</b> {data.campaign.demoDisclaimer}
          </Notice>
        )}
        {(!data.providers.text.live || !data.providers.image.live) && (
          <div className="mt-3 flex flex-wrap gap-2 text-[12px] text-subtle">
            {!data.providers.text.live && <Badge tone="review">Tekst: MOCK (nema ANTHROPIC_API_KEY)</Badge>}
            {!data.providers.image.live && <Badge tone="review">Slike: proceduralne pozadine (nema OPENAI_API_KEY)</Badge>}
          </div>
        )}
      </header>
      <div className="flex flex-1 flex-col lg:flex-row">
        <nav className="border-b border-line lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
          <ol className="flex gap-1 overflow-x-auto p-3 lg:flex-col lg:overflow-visible">
            {data.stages.map((s, i) => (
              <li key={s.key}>
                <button
                  onClick={() => setActive(s.key as StageKey)}
                  className={cx("focus-ring flex w-full min-w-44 items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors lg:min-w-0", active === s.key ? "bg-raised" : "hover:bg-raised/50")}
                >
                  <span className="w-5 font-display text-[11px] text-subtle">{String(i + 1).padStart(2, "0")}</span>
                  {ICON[s.state.status]}
                  <span className="min-w-0 flex-1">
                    <span className={cx("block truncate text-[13px]", active === s.key ? "text-fg" : "text-muted")}>{s.label}</span>
                    <span className="block text-[10.5px] text-subtle">{STATUS_TXT[s.state.status]}</span>
                  </span>
                </button>
              </li>
            ))}
            <li className="lg:mt-3 lg:border-t lg:border-line lg:pt-3">
              <button onClick={() => setActive("history")} className={cx("flex w-full min-w-32 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px]", active === "history" ? "bg-raised text-fg" : "text-muted hover:bg-raised/50")}>
                <RotateCcw className="size-4" /> Povijest izvođenja
              </button>
            </li>
          </ol>
        </nav>
        <section className="min-w-0 flex-1 p-5 lg:p-8">{active === "history" ? <HistoryPanel /> : <StagePanel stage={active} />}</section>
      </div>
    </div>
  );
}

function GateChip() {
  const { data } = useWS();
  const g = data.gate;
  return (
    <div className={cx("rounded-xl border px-4 py-2.5 text-[13px]", g.canPublish ? "border-pass/30 bg-pass/5" : "border-line-strong bg-panel")}>
      <div className="flex items-center gap-2 font-medium">
        {g.canPublish ? <ShieldCheck className="size-4 text-pass" /> : <AlertTriangle className="size-4 text-review" />}
        {g.canPublish ? "Spremno za objavu" : `Objava blokirana · ${g.blockers.length} blokada`}
      </div>
      {g.counts.total > 0 && (
        <div className="mt-0.5 flex gap-3 text-[12px]">
          <span className="text-pass">{g.counts.PASS} PASS</span>
          <span className="text-fail">{g.counts.FAIL} FAIL</span>
          <span className="text-review">{g.counts.HUMAN_REVIEW} HUMAN REVIEW</span>
        </div>
      )}
    </div>
  );
}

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
  const { data, run, running } = useWS();
  const s = data.stages.find((x) => x.key === stage)!;
  const last = data.runs.find((r) => r.id === s.state.lastRunId) ?? data.runs.find((r) => r.stage === stage);
  const missing = s.dependsOn.filter((d) => !["done", "approved", "stale"].includes(data.stages.find((x) => x.key === d)!.state.status));
  const [reviewer, setReviewer] = useReviewer();
  const toast = useToast();
  const { reload } = useWS();
  const isRunning = running.has(stage) || s.state.status === "running";
  const Panel = PANELS[stage];
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-lime">Faza {String(data.stages.indexOf(s) + 1).padStart(2, "0")} · {s.ai === "text" ? "AI tekst" : s.ai === "image" ? "AI slike" : "Deterministički"}</div>
          <h2 className="font-display text-2xl font-bold tracking-tight">{s.label}</h2>
          <p className="mt-1 max-w-2xl text-[13.5px] text-muted">{s.description}</p>
          {last && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-subtle">
              <ModeBadge mode={last.mode} />
              <span>{last.provider}{last.model ? ` · ${last.model}` : ""}</span>
              <span>· {new Date(last.startedAt).toLocaleString("hr-HR")}</span>
              {last.attempts > 1 && <span>· {last.attempts} pokušaja</span>}
              {last.status === "failed" && <Badge tone="fail">Neuspjelo</Badge>}
            </div>
          )}
        </div>
        <div className="flex flex-col items-stretch gap-2 md:items-end">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" loading={isRunning} disabled={missing.length > 0} icon={<Play className="size-4" />} onClick={() => run(stage, stage === "brand_research" || stage === "product_research" ? { force: true } : {})}>
              {s.state.status === "idle" ? "Pokreni fazu" : "Ponovi fazu"}
            </Button>
          </div>
          {["done", "stale"].includes(s.state.status) && stage !== "export" && (
            <div className="flex gap-2">
              <Input placeholder="Ime odobravatelja" value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="h-8 w-44 text-[13px]" />
              <Button size="sm" onClick={async () => {
                try { await api(`/api/campaigns/${data.campaign.id}/stages/${stage}/approve`, { method: "POST", json: { reviewer } }); toast("Faza odobrena"); reload(); } catch (e) { toast((e as Error).message, "err"); }
              }}>Odobri fazu</Button>
            </div>
          )}
          {s.state.status === "approved" && <div className="text-[12px] text-pass">Odobrio: {s.state.approvedBy} · {s.state.approvedAt && new Date(s.state.approvedAt).toLocaleString("hr-HR")}</div>}
        </div>
      </div>
      {missing.length > 0 && <Notice tone="warn">Najprije dovrši: {missing.map((m) => data.stages.find((x) => x.key === m)!.label).join(", ")}.</Notice>}
      {s.state.status === "stale" && <Notice tone="warn">Ulazni podaci ove faze promijenjeni su nakon zadnjeg izvođenja. Ponovi fazu da bi rezultati bili usklađeni.</Notice>}
      {s.state.status === "failed" && s.state.error && <Notice tone="danger"><b>Faza nije uspjela:</b> {s.state.error} — ispravi uzrok i pokreni ponovno (retry je automatski pokušan za privremene greške).</Notice>}
      {last && last.warnings.length > 0 && (
        <details className="rounded-lg border border-review/20 bg-review/5 px-4 py-2.5 text-[13px] text-review">
          <summary className="cursor-pointer font-medium">{last.warnings.length} upozorenja zadnjeg izvođenja</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">{last.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </details>
      )}
      <Panel />
    </div>
  );
}
