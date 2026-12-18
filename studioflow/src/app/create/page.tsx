"use client";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, CheckCircle2, ImagePlus, Loader2, Plus, Sparkles, Wand2 } from "lucide-react";
import { Button, ErrorBox, PageHeader, Spinner, useToast } from "@/components/ui";
import { NewProjectDialog } from "@/components/project-dialog";
import { Thumb } from "@/components/thumbs";
import { api, useApi } from "@/lib/client";
import { CONTENT_TYPES, FORMATS, STYLES, catLabel } from "@/lib/catalog";
import type { Content, ContentType, Format, Media, Project, Style } from "@/lib/types";
import type { Overview } from "@/lib/overview";
import { cx } from "@/lib/util";

const STEPS = ["Analiziram ocjene kvalitete fotografija", "Biram uvodni kadar i slažem priču", "Usklađujem trajanje i prijelaze sa stilom", "Dodajem tekst, logo i završni ekran", "Pripremam pregled u editoru"];

function Creator() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { data: overview, error } = useApi<Overview>("/api/overview");
  const [projectId, setProjectId] = useState<string | null>(params.get("project"));
  const { data: proj } = useApi<{ project: Project; media: Media[] }>(projectId ? `/api/projects/${projectId}` : null);
  const [selected, setSelected] = useState<string[]>(() => params.get("media")?.split(",").filter(Boolean) ?? []);
  const [type, setType] = useState<ContentType>("reel");
  const [style, setStyle] = useState<Style>("elegant");
  const [format, setFormat] = useState<Format>("9:16");
  const [newOpen, setNewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);

  const media = useMemo(() => (proj?.project.id === projectId ? proj.media.filter((m) => m.kind !== "audio") : []), [proj, projectId]);
  useEffect(() => {
    // drop selections that don't belong to the chosen project
    if (media.length) setSelected((s) => s.filter((id) => media.some((m) => m.id === id)));
  }, [media]);
  useEffect(() => {
    if (type === "story") setFormat("9:16");
    if (type === "carousel" && format === "9:16") setFormat("4:5");
  }, [type]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const ordered = media.filter((m) => selected.includes(m.id)).map((m) => m.id);
  const aiPick = () => {
    const n = Math.min(type === "carousel" ? 10 : 8, media.length);
    const best = [...media].sort((a, b) => (b.score?.total ?? 0) + (b.favorite ? 15 : 0) - ((a.score?.total ?? 0) + (a.favorite ? 15 : 0))).slice(0, n);
    setSelected(media.filter((m) => best.includes(m)).map((m) => m.id));
  };
  const typeName = CONTENT_TYPES.find((t) => t.id === type)!.label;
  const cta = type === "reel" ? "Generiraj Reel" : "Generiraj sadržaj";
  const ready = !!projectId && ordered.length > 0 && !(type === "beforeAfter" && ordered.length < 2);

  const generate = async () => {
    if (!ready) return;
    setBusy(true);
    setStep(0);
    const ticker = setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 650);
    try {
      const [{ content }] = await Promise.all([api<{ content: Content }>("/api/contents", { method: "POST", json: { projectId, mediaIds: ordered, type, style, format } }), new Promise((r) => setTimeout(r, 2600))]);
      router.push(`/editor/${content.id}?new=1`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
      setBusy(false);
    } finally {
      clearInterval(ticker);
    }
  };

  if (error) return <ErrorBox error={error} />;
  if (!overview)
    return (
      <div className="grid place-items-center h-[60vh]">
        <Spinner />
      </div>
    );

  return (
    <div className="animate-fade-up pb-28 lg:pb-0">
      <PageHeader eyebrow="AI Creator" title="Od fotografija do objave" subtitle="Odaberite fotografije i stil — StudioFlow složi redoslijed, trajanje, prijelaze, tekst i logo. Sve možete urediti u editoru." />
      <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
        <div className="space-y-6">
          {/* 1. project */}
          <Section n={1} title="Projekt" done={!!projectId}>
            <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-thin">
              <button onClick={() => setNewOpen(true)} className="shrink-0 w-36 aspect-[4/5] rounded-2xl border-2 border-dashed border-line hover:border-gold grid place-items-center text-muted hover:text-ink transition">
                <span className="text-center text-sm">
                  <Plus className="size-6 mx-auto mb-1" />
                  Novi projekt
                </span>
              </button>
              {overview.projects.map((p) => (
                <button key={p.id} onClick={() => (setProjectId(p.id), setSelected([]))} className={cx("shrink-0 w-36 text-left rounded-2xl overflow-hidden border-2 transition", projectId === p.id ? "border-gold" : "border-transparent")}>
                  <div className="relative aspect-[4/5] bg-sand">
                    <Thumb id={overview.thumbs[p.id]} className="w-full h-full" />
                    {projectId === p.id && <CheckCircle2 className="absolute top-2 right-2 size-6 text-white fill-gold" />}
                  </div>
                  <div className="p-2 bg-white">
                    <div className="text-[13px] font-medium truncate">{p.name}</div>
                    <div className="text-[11px] text-muted">
                      {catLabel(p.category)} · {overview.counts[p.id]?.photos ?? 0}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </Section>

          {/* 2. photos */}
          <Section
            n={2}
            title="Fotografije"
            done={ordered.length > 0}
            right={
              media.length > 0 && (
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" icon={<Wand2 className="size-4 text-gold" />} onClick={aiPick}>
                    AI odabir
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelected(selected.length === media.length ? [] : media.map((m) => m.id))}>
                    {selected.length === media.length ? "Ništa" : "Sve"}
                  </Button>
                </div>
              )
            }
          >
            {!projectId ? (
              <p className="text-sm text-muted">Najprije odaberite projekt.</p>
            ) : !proj ? (
              <Spinner />
            ) : media.length === 0 ? (
              <div className="text-sm text-muted">
                Projekt još nema fotografija.{" "}
                <Link href={`/projects/${projectId}`} className="text-gold font-medium inline-flex items-center gap-1">
                  <ImagePlus className="size-4" /> Učitaj fotografije
                </Link>
              </div>
            ) : (
              <>
                <p className="text-xs text-muted mb-3">
                  Odabrano <b className="text-ink">{ordered.length}</b> od {media.length} · redoslijed slijedi galeriju projekta (mijenja se u editoru). {type === "beforeAfter" && "Before / After: fotografije idu u parovima (prije, poslije)."}
                </p>
                <div className="grid grid-cols-4 sm:grid-cols-6 xl:grid-cols-8 gap-1.5">
                  {media.map((m) => {
                    const i = ordered.indexOf(m.id);
                    return (
                      <button key={m.id} onClick={() => toggle(m.id)} className={cx("relative aspect-[4/5] rounded-lg overflow-hidden", i >= 0 && "ring-[3px] ring-gold ring-offset-1")}>
                        <Thumb id={m.id} className="w-full h-full" />
                        {i >= 0 && <span className="absolute top-1 left-1 size-5 rounded-full bg-gold text-white text-[10px] font-semibold grid place-items-center">{i + 1}</span>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </Section>

          {/* 3. type */}
          <Section n={3} title="Vrsta sadržaja" done>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {CONTENT_TYPES.map((t) => (
                <Choice key={t.id} active={type === t.id} onClick={() => setType(t.id)} title={t.label} sub={t.desc} />
              ))}
            </div>
          </Section>

          {/* 4. style */}
          <Section n={4} title="Vizualni stil" done>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {STYLES.map((s) => (
                <button key={s.id} onClick={() => setStyle(s.id)} className={cx("rounded-2xl border-2 p-2 text-left transition", style === s.id ? "border-ink bg-white shadow-sm" : "border-transparent bg-white hover:border-line")}>
                  <div className="aspect-[4/3] rounded-xl mb-2 relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${s.swatch[0]}, ${s.swatch[1]})` }}>
                    <span className={cx("absolute bottom-1.5 left-2 text-white text-[15px] drop-shadow", s.id === "modern" || s.id === "minimal" || s.id === "dynamic" || s.id === "trendy" ? "font-semibold font-sans text-[11px] uppercase tracking-wide" : "h-display")}>Aa</span>
                    {style === s.id && <Check className="absolute top-1.5 right-1.5 size-4 text-white drop-shadow" />}
                  </div>
                  <div className="text-[13px] font-semibold">{s.label}</div>
                  <div className="text-[11px] text-muted leading-snug line-clamp-2">{s.desc}</div>
                </button>
              ))}
            </div>
          </Section>

          {/* 5. format */}
          <Section n={5} title="Format" done>
            <div className="flex flex-wrap gap-3">
              {FORMATS.map((f) => (
                <button key={f.id} onClick={() => setFormat(f.id)} className={cx("rounded-2xl border-2 px-4 py-3 flex items-center gap-3 transition bg-white", format === f.id ? "border-ink" : "border-transparent hover:border-line")}>
                  <span className="grid place-items-center size-10">
                    <span className={cx("block rounded-[4px] border-2", format === f.id ? "border-gold bg-gold-soft" : "border-[#cbbfa9]")} style={{ width: f.w >= f.h ? 36 : (36 * f.w) / f.h, height: f.h >= f.w ? 36 : (36 * f.h) / f.w }} />
                  </span>
                  <span className="text-left">
                    <span className="block font-semibold text-sm">{f.id}</span>
                    <span className="block text-[11px] text-muted">{f.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </Section>
        </div>

        {/* summary */}
        <aside className="hidden lg:block sticky top-10 card p-5">
          <div className="eyebrow mb-3">Sažetak</div>
          <dl className="text-sm space-y-2.5">
            <Row k="Projekt" v={overview.projects.find((p) => p.id === projectId)?.name ?? "—"} />
            <Row k="Fotografije" v={ordered.length ? `${ordered.length} odabrano` : "—"} />
            <Row k="Vrsta" v={typeName} />
            <Row k="Stil" v={STYLES.find((s) => s.id === style)!.label} />
            <Row k="Format" v={format} />
          </dl>
          <Button variant="gold" size="lg" className="w-full mt-5" disabled={!ready} onClick={generate} icon={<Sparkles className="size-5" />}>
            {cta}
          </Button>
          {!ready && <p className="text-xs text-muted mt-2 text-center">{!projectId ? "Odaberite projekt." : type === "beforeAfter" ? "Odaberite barem 2 fotografije." : "Odaberite barem jednu fotografiju."}</p>}
        </aside>
      </div>

      {/* mobile CTA */}
      <div className="lg:hidden fixed bottom-16 inset-x-0 z-30 p-3 bg-ivory/95 backdrop-blur border-t border-line" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <Button variant="gold" size="lg" className="w-full" disabled={!ready} onClick={generate} icon={<Sparkles className="size-5" />}>
          {cta} {ordered.length ? `· ${ordered.length}` : ""}
        </Button>
      </div>

      {busy && (
        <div className="fixed inset-0 z-[70] bg-ink/90 backdrop-blur grid place-items-center p-6">
          <div className="max-w-sm w-full text-ivory animate-fade-up">
            <div className="relative size-20 mx-auto mb-6">
              <div className="absolute inset-0 rounded-full border-2 border-gold/30" />
              <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-gold-2 animate-spin" />
              <Sparkles className="absolute inset-0 m-auto size-7 text-gold-2" />
            </div>
            <div className="h-display text-3xl text-center mb-6">Pripremam {typeName}</div>
            <ul className="space-y-2.5">
              {STEPS.map((s, i) => (
                <li key={s} className={cx("flex items-center gap-3 text-sm transition", i <= step ? "text-ivory" : "text-[#6f655a]")}>
                  {i < step ? <CheckCircle2 className="size-4 text-gold-2" /> : i === step ? <Loader2 className="size-4 animate-spin text-gold-2" /> : <span className="size-4 rounded-full border border-[#4a4036]" />}
                  {s}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-[#7d7266] mt-6 text-center">Plan objave nastaje odmah; pravi MP4 renderira se kad kliknete „Export MP4” u editoru.</p>
          </div>
        </div>
      )}
      <NewProjectDialog open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}

function Section({ n, title, done, right, children }: { n: number; title: string; done?: boolean; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className={cx("size-7 rounded-full grid place-items-center text-[13px] font-semibold", done ? "bg-ink text-gold-2" : "bg-sand text-muted")}>{n}</span>
          <h2 className="h-display text-[24px]">{title}</h2>
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Choice({ active, onClick, title, sub }: { active: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button onClick={onClick} className={cx("rounded-2xl border-2 p-3 text-left transition", active ? "border-ink bg-ink text-ivory" : "border-line bg-white hover:border-[#d6cab6]")}>
      <div className="text-[13.5px] font-semibold">{title}</div>
      <div className={cx("text-[11.5px] mt-0.5", active ? "text-[#cfc5b6]" : "text-muted")}>{sub}</div>
    </button>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{k}</dt>
      <dd className="font-medium text-right truncate">{v}</dd>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Creator />
    </Suspense>
  );
}
