import Link from "next/link";
import { ArrowRight, FlaskConical, Plus } from "lucide-react";
import { requireContext } from "@/lib/context";
import { STAGES } from "@/lib/domain/schemas";
import { listCampaigns } from "@/lib/services/domain";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { evaluateGate } from "@/lib/qa/gate";
import { providerStatus } from "@/lib/util/env";
import { DemoButton } from "@/components/demo-button";
import { CampaignActions } from "@/components/entity-actions";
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
      const fmt = b.campaign.brief.formats[0] ?? "feed";
      const covers = b.concepts.map((k) => b.slides.filter((s) => s.conceptId === k.id && s.format === fmt).sort((x, y) => x.order - y.order)[0]).filter(Boolean).slice(0, 3);
      return { c, gate, done, stale, failed, slides: b.slides.length, concepts: b.concepts.length, covers };
    }),
  );
  const status = providerStatus();
  return (
    <div className="ambient min-h-screen"><div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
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
          { k: "Tekstualni AI", v: `${status.text.label} · ${status.text.model}`, live: status.text.live },
          { k: "Generiranje slika", v: status.image.misconfigured ? "IMAGE_PROVIDER=openai, ali nema ključa → proceduralno" : `${status.image.label} · ${status.image.model}`, live: status.image.live },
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
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ c, gate, done, stale, failed, slides, concepts, covers }, idx) => {
            const readiness = gate.counts.total ? Math.round((gate.counts.PASS / gate.counts.total) * 100) : 0;
            return (
              <Link key={c.id} href={`/campaigns/${c.id}`} className={`group overflow-hidden rounded-2xl border border-line bg-panel transition hover:-translate-y-0.5 hover:border-lime/40 hover:shadow-[0_20px_60px_-30px_rgba(198,244,50,0.35)] ${idx === 0 ? "md:col-span-2 xl:col-span-2" : ""}`}>
                <div className="relative flex h-56 items-end gap-3 overflow-hidden bg-gradient-to-br from-lime/[0.10] via-ink to-ink px-5 pb-0 pt-6">
                  {covers.length ? (
                    covers.map((s, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={s!.id} src={`/api/slides/${s!.id}/render?v=${s!.version}`} alt="" className="aspect-[4/5] w-36 rounded-t-xl object-cover shadow-2xl ring-1 ring-white/10 transition duration-300 group-hover:-translate-y-1" style={{ transform: `rotate(${(i - 1) * 3}deg)`, transitionDelay: `${i * 40}ms` }} />
                    ))
                  ) : (
                    <div className="mb-6 text-sm text-subtle">Vizuali se pojavljuju nakon faze Kreiraj.</div>
                  )}
                  <div className="absolute left-4 top-4 z-10">
                    <CampaignActions id={c.id} name={c.name} slides={slides} concepts={concepts} />
                  </div>
                  <div className="absolute right-4 top-4 flex gap-1.5">
                    <StatusLabel status={c.status} />
                    {c.isDemo && <span className="rounded border border-info/25 bg-info/10 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-info">Demo</span>}
                  </div>
                </div>
                <div className="space-y-3 p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-display text-[17px] font-semibold">{c.name}</span>
                      <ArrowRight className="size-4 shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-lime" />
                    </div>
                    <div className="mt-0.5 text-[12.5px] text-muted">{c.brandName} · {concepts} koncepta · {slides} slajdova · {new Date(c.updatedAt).toLocaleDateString("hr-HR")}</div>
                  </div>
                  <div className="flex gap-0.5">
                    {STAGES.map((s) => {
                      const st = c.stages[s]?.status ?? "idle";
                      return <span key={s} className={`h-1.5 flex-1 rounded-full ${st === "done" || st === "approved" ? "bg-lime" : st === "stale" ? "bg-review/70" : st === "failed" ? "bg-fail" : st === "running" ? "bg-info" : "bg-raised"}`} />;
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                    <span className="text-muted">{done}/10 faza{stale ? ` · ${stale} zastarjelo` : ""}{failed ? ` · ${failed} greška` : ""}</span>
                    <span className={gate.canPublish ? "text-pass" : "text-review"}>{gate.counts.total ? `${readiness}% spremno · ${gate.blockers.length} blokada` : "QA nije pokrenut"}</span>
                  </div>
                </div>
              </Link>
            );
          })}
          <Link href="/campaigns/new" className="grid min-h-60 place-items-center rounded-2xl border border-dashed border-line-strong text-center text-muted transition hover:border-lime/50 hover:text-fg">
            <span><Plus className="mx-auto mb-2 size-6 text-lime" />Nova kampanja<br /><span className="text-[12px] text-subtle">Brief → 3 objave u nekoliko minuta</span></span>
          </Link>
        </div>
      )}
    </div></div>
  );
}
