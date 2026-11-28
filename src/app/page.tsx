import Link from "next/link";
import { ArrowRight, FlaskConical, Plus } from "lucide-react";
import { requireContext } from "@/lib/context";
import { STAGES } from "@/lib/domain/schemas";
import { listCampaigns } from "@/lib/services/domain";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { evaluateGate } from "@/lib/qa/gate";
import { providerStatus } from "@/lib/util/env";
import { DemoButton } from "@/components/demo-button";
import { PageHeader, StatusLabel } from "@/components/page";

export default async function Dashboard() {
  const ctx = await requireContext();
  const campaigns = await listCampaigns(ctx);
  const rows = await Promise.all(
    campaigns.map(async (c) => {
      const b = await loadCampaignBundle(ctx, c.id);
      const gate = evaluateGate(b.campaign, b.concepts, b.checks, b.approvals);
      const done = STAGES.filter((s) => ["done", "approved"].includes(c.stages[s]?.status ?? "")).length;
      const stale = STAGES.filter((s) => c.stages[s]?.status === "stale").length;
      const failed = STAGES.filter((s) => c.stages[s]?.status === "failed").length;
      return { c, gate, done, stale, failed, slides: b.slides.length, concepts: b.concepts.length };
    }),
  );
  const status = providerStatus();
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
      <PageHeader
        eyebrow="Workspace"
        title="Kampanje"
        subtitle="Od brand briefa do provjerenih Instagram objava. Svaka faza se sprema, može se ponoviti zasebno i ima jasan trag izvora."
        actions={
          <>
            <DemoButton />
            <Link href="/campaigns/new" className="focus-ring inline-flex h-10 items-center gap-2 rounded-lg bg-lime px-4 text-sm font-medium text-ink hover:bg-[#d4fb55]">
              <Plus className="size-4" /> Nova kampanja
            </Link>
          </>
        }
      />

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        {[
          { k: "Tekstualni AI", v: status.text.live ? `Anthropic · ${status.text.model}` : "Mock (bez ANTHROPIC_API_KEY)", live: status.text.live },
          { k: "Generiranje slika", v: status.image.live ? `OpenAI · ${status.image.model}` : status.image.misconfigured ? "IMAGE_PROVIDER=openai, ali nema ključa → proceduralno" : "Proceduralne pozadine (bez AI-ja)", live: status.image.live },
          { k: "Podaci i storage", v: status.data.backend === "supabase" ? "Supabase (Postgres + Storage + Auth)" : "Lokalno (JSON + datoteke)", live: status.data.ready },
        ].map((x) => (
          <div key={x.k} className="rounded-xl border border-line bg-panel px-4 py-3.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
              {x.k}
              <span className={`size-1.5 rounded-full ${x.live ? "bg-lime shadow-[0_0_8px_#c6f432]" : "bg-review"}`} />
            </div>
            <div className="mt-1.5 text-sm">{x.v}</div>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="grid-bg rounded-2xl border border-dashed border-line-strong px-8 py-16 text-center">
          <FlaskConical className="mx-auto size-8 text-lime" />
          <h2 className="mt-4 font-display text-2xl font-bold tracking-tight">Još nema kampanja</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted">
            Učitaj demonstracijski projekt GymBeam Hrvatska (javni podaci sa gymbeam.hr, tri koncepta, službeni packshotovi, potpuni QA) ili kreni od vlastitog brenda.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <DemoButton primary />
            <Link href="/brands/new" className="focus-ring inline-flex h-10 items-center rounded-lg border border-line-strong bg-raised px-4 text-sm hover:border-subtle">
              Dodaj brend
            </Link>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line">
          {rows.map(({ c, gate, done, stale, failed, slides, concepts }) => (
            <Link key={c.id} href={`/campaigns/${c.id}`} className="group grid grid-cols-1 gap-4 border-b border-line bg-panel px-5 py-4 last:border-b-0 hover:bg-raised md:grid-cols-[1fr_220px_220px_24px] md:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-display text-[15px] font-semibold">{c.name}</span>
                  <StatusLabel status={c.status} />
                  {c.isDemo && <span className="rounded border border-info/25 bg-info/10 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-info">Demo · nije odobreno</span>}
                </div>
                <div className="mt-1 text-[13px] text-muted">
                  {c.brandName} · {concepts} koncepta · {slides} slajdova · ažurirano {new Date(c.updatedAt).toLocaleString("hr-HR", { dateStyle: "medium", timeStyle: "short" })}
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex justify-between text-[12px] text-muted">
                  <span>Pipeline</span>
                  <span>
                    {done}/10{stale ? ` · ${stale} zastarjelo` : ""}
                    {failed ? ` · ${failed} greška` : ""}
                  </span>
                </div>
                <div className="flex gap-0.5">
                  {STAGES.map((s) => {
                    const st = c.stages[s]?.status ?? "idle";
                    return <span key={s} className={`h-1.5 flex-1 rounded-full ${st === "done" || st === "approved" ? "bg-lime" : st === "stale" ? "bg-review/70" : st === "failed" ? "bg-fail" : st === "running" ? "bg-info" : "bg-raised"}`} />;
                  })}
                </div>
              </div>
              <div className="text-[12.5px]">
                {gate.counts.total ? (
                  <div className="flex gap-3">
                    <span className="text-pass">{gate.counts.PASS} pass</span>
                    <span className="text-fail">{gate.counts.FAIL} fail</span>
                    <span className="text-review">{gate.counts.HUMAN_REVIEW} review</span>
                  </div>
                ) : (
                  <span className="text-subtle">QA još nije pokrenut</span>
                )}
                <div className={`mt-1 ${gate.canPublish ? "text-pass" : "text-subtle"}`}>{gate.canPublish ? "Spremno za objavu" : `${gate.blockers.length} blokada objave`}</div>
              </div>
              <ArrowRight className="hidden size-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-lime md:block" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
