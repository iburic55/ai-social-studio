import Link from "next/link";
import { ArrowRight, Boxes, CheckCircle2, Download, FlaskConical, GalleryVerticalEnd, Plus, Rocket, Sparkles, Store, Wand2 } from "lucide-react";
import { requireContext } from "@/lib/context";
import { STAGES } from "@/lib/domain/schemas";
import { listBrands, listCampaigns } from "@/lib/services/domain";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { evaluateGate } from "@/lib/qa/gate";
import { loadFeatures } from "@/lib/services/feature-settings";
import { DemoButton } from "@/components/demo-button";
import { CampaignActions } from "@/components/entity-actions";
import { StatusLabel } from "@/components/page";

export default async function Dashboard() {
  const ctx = await requireContext();
  const [campaigns, brands] = await Promise.all([listCampaigns(ctx), listBrands(ctx)]);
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
  const features = await loadFeatures();
  const posts = rows.reduce((n, r) => n + r.concepts, 0);
  const withVisuals = rows.filter((r) => r.slides > 0).length;
  const ready = rows.filter((r) => r.gate.canPublish).length;
  const exported = rows.filter((r) => ["done", "approved"].includes(r.c.stages.export?.status ?? "")).length;
  const latest = rows[0]?.c;
  const steps = [
    { icon: Store, title: "Brend", done: brands.length > 0, href: "/brands/new", cta: "Dodaj brend" },
    { icon: Rocket, title: "Kampanja", done: campaigns.length > 0, href: brands.length === 1 ? `/campaigns/new?brand=${brands[0].id}` : "/campaigns/new", cta: "Nova kampanja" },
    { icon: Wand2, title: "Generiraj", done: withVisuals > 0, href: latest ? `/campaigns/${latest.id}?autopilot=1` : "/campaigns/new", cta: "Pokreni autopilot" },
    { icon: Download, title: "Uredi i izvezi", done: exported > 0 || ready > 0, href: latest ? `/campaigns/${latest.id}` : "/campaigns/new", cta: "Otvori radni prostor" },
  ];
  const nextIdx = steps.findIndex((x) => !x.done);
  const primary = nextIdx === -1 ? { href: "/campaigns/new", cta: "Nova kampanja" } : steps[nextIdx];
  const stats = [
    { k: "brendova", v: brands.length, href: "/brands", icon: Boxes, tone: "text-violet" },
    { k: "kampanja", v: campaigns.length, href: "/#kampanje", icon: Rocket, tone: "text-lime" },
    { k: "objava", v: posts, href: "/posts", icon: GalleryVerticalEnd, tone: "text-pink" },
    { k: "spremno", v: ready, href: "/posts", icon: CheckCircle2, tone: "text-pass" },
  ];
  return (
    <div className="ambient min-h-screen"><div className="mx-auto max-w-6xl px-5 py-7 lg:px-10 lg:py-9">
      <section className="rise relative mb-7 overflow-hidden rounded-3xl border border-line bg-panel/70 p-5 md:p-7">
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-lime/30 bg-lime/10 px-2.5 py-0.5 text-[11px] font-semibold text-lime">
              <Sparkles className="size-3" /> AI recept
            </div>
            <h1 className="font-display text-[28px] font-bold leading-[1.08] tracking-tight md:text-[38px]">
              Od brenda do <span className="text-gradient">tri gotove objave</span>
            </h1>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              {stats.map((s) => (
                <Link key={s.k} href={s.href} className="flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
                  <s.icon className={`size-3.5 ${s.tone}`} /> <b className="font-display text-[15px] text-fg tabular-nums">{s.v}</b> {s.k}
                </Link>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {features.demo && <DemoButton />}
            <Link href={primary.href} className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl bg-lime px-5 text-sm font-semibold text-on-accent shadow-[0_10px_30px_-12px_var(--color-lime)] hover:bg-lime-hover">
              {primary.cta} <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>

        {/* guided steps: one compact progress strip */}
        <ol data-tour="steps" className="relative mt-6 grid grid-cols-2 gap-2 md:grid-cols-4">
          {steps.map((x, i) => {
            const current = i === nextIdx;
            return (
              <li key={x.title}>
                <Link href={x.href} className={`card-hover flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${current ? "border-lime/50 bg-lime/[0.07]" : "border-line bg-panel"}`}>
                  <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${x.done ? "bg-pass/15 text-pass" : current ? "pulse bg-lime text-on-accent" : "bg-raised text-subtle"}`}>
                    {x.done ? <CheckCircle2 className="size-4" /> : <x.icon className="size-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-subtle">{i + 1} · {x.done ? <span className="text-pass">gotovo</span> : current ? <span className="text-lime">sljedeće</span> : "čeka"}</span>
                    <span className="block truncate text-[13.5px] font-semibold">{x.title}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <div id="kampanje" className="mb-4 flex scroll-mt-6 items-end justify-between gap-3">
        <h2 className="font-display text-[20px] font-bold tracking-tight">Kampanje</h2>
        <Link href="/campaigns/new" className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-panel px-3 text-[13px] hover:border-lime/50 hover:text-lime">
          <Plus className="size-4" /> Nova
        </Link>
      </div>

      {rows.length === 0 ? (
        <div className="grid-bg rounded-2xl border border-dashed border-line-strong px-8 py-16 text-center">
          <FlaskConical className="mx-auto size-8 text-lime" />
          <h2 className="mt-4 font-display text-2xl font-bold tracking-tight">Još nema kampanja</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted">Dodaj brend (AI istraži web-stranicu), zatim napravi kampanju i pokreni autopilot.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link href="/brands/new" className="focus-ring inline-flex h-10 items-center rounded-lg bg-lime px-4 text-sm font-medium text-on-accent hover:bg-lime-hover">
              Dodaj brend
            </Link>
            {features.demo && <DemoButton />}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ c, gate, done, stale, failed, slides, concepts, covers }, idx) => {
            const readiness = gate.counts.total ? Math.round((gate.counts.PASS / gate.counts.total) * 100) : 0;
            return (
              <Link key={c.id} href={`/campaigns/${c.id}`} className={`card-hover group overflow-hidden rounded-2xl border border-line bg-panel ${idx === 0 ? "md:col-span-2 xl:col-span-2" : ""}`}>
                <div className="relative flex h-56 items-end gap-3 overflow-hidden bg-gradient-to-br from-lime/[0.14] via-raised/40 to-info/[0.08] px-5 pb-0 pt-6">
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
