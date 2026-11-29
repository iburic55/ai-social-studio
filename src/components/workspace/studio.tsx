"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, History, ImageIcon, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import type { CarouselSlide, SlideContent } from "@/lib/domain/schemas";
import { api, Badge, Button, Card, Empty, Field, Input, Notice, Select, Textarea, cx, useToast } from "@/components/ui";
import { slideSrc, useWS } from "./context";
import { PhonePreview } from "./ig-preview";
import { AiAssist } from "./ai-assist";

const LAYOUTS: [SlideContent["layout"], string][] = [
  ["hero", "Hero (hook + packshot)"],
  ["statement", "Statement (centrirano)"],
  ["checklist", "Checklist (stavka po retku)"],
  ["product", "Product (službeni packshot + činjenice)"],
  ["cta", "CTA (gumb + poziv)"],
];
const STYLES: [SlideContent["style"], string][] = [
  ["editorial-dark", "Editorial dark"],
  ["lime-pop", "Accent pop"],
  ["mono-minimal", "Mono minimal"],
];
const RATIO: Record<string, string> = { feed: "aspect-[4/5]", square: "aspect-square", story: "aspect-[9/16]" };

export function StudioPanel() {
  const { data } = useWS();
  const concepts = data.concepts.filter((c) => c.status !== "rejected" && data.slides.some((s) => s.conceptId === c.id));
  const [conceptId, setConceptId] = useState(concepts[0]?.id ?? "");
  const formats = useMemo(() => [...new Set(data.slides.filter((s) => s.conceptId === conceptId).map((s) => s.format))], [data.slides, conceptId]);
  const [format, setFormat] = useState(formats[0] ?? "feed");
  useEffect(() => {
    if (!formats.includes(format) && formats[0]) setFormat(formats[0]);
  }, [formats, format]);
  const slides = data.slides.filter((s) => s.conceptId === conceptId && s.format === format).sort((a, b) => a.order - b.order);
  const [slideId, setSlideId] = useState(slides[0]?.id ?? "");
  useEffect(() => {
    if (!slides.some((s) => s.id === slideId) && slides[0]) setSlideId(slides[0].id);
  }, [slides, slideId]);
  const slide = slides.find((s) => s.id === slideId);
  const [preview, setPreview] = useState<string | null>(null);
  const { renderKey } = useWS();

  if (!concepts.length) return <Empty title="Još nema slajdova">Pokreni fazu Carousel generation (potrebni su copy i pozadine).</Empty>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {concepts.map((c) => (
          <button key={c.id} onClick={() => setConceptId(c.id)} className={cx("rounded-lg border px-3 py-1.5 text-[13px]", c.id === conceptId ? "border-lime/50 bg-lime/10 text-lime" : "border-line-strong text-muted hover:text-fg")}>
            0{c.order + 1} · {c.title}
          </button>
        ))}
        <div className="ml-auto flex rounded-lg border border-line-strong p-0.5">
          {formats.map((f) => (
            <button key={f} onClick={() => setFormat(f)} className={cx("rounded-md px-3 py-1 text-[12.5px]", f === format ? "bg-raised text-fg" : "text-muted")}>
              {f === "feed" ? "Feed 4:5" : f === "square" ? "Square 1:1" : "Story 9:16"}
            </button>
          ))}
        </div>
      </div>
      <SlideStrip slides={slides} active={slideId} onSelect={setSlideId} conceptId={conceptId} format={format} livePreview={preview} />
      {slide && (
        <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
          <div className="xl:sticky xl:top-48 xl:self-start">
            <PhonePreview
              images={slides.map((s) => (s.id === slide.id && preview ? preview : slideSrc(s.id, s.version, renderKey)))}
              format={format}
              handle={data.brand.instagramHandle}
              caption={data.captions[conceptId]?.text}
              index={Math.max(0, slides.findIndex((s) => s.id === slideId))}
              onIndex={(i) => setSlideId(slides[i].id)}
              demo={data.campaign.isDemo}
            />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[12px] text-subtle">
              <a className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-raised px-3 text-[13px] text-fg hover:border-subtle" href={slideSrc(slide.id, slide.version, renderKey, "&format=png&download=1")}><Download className="size-3.5" /> PNG</a>
              <a className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-raised px-3 text-[13px] text-fg hover:border-subtle" href={slideSrc(slide.id, slide.version, renderKey, "&format=jpg&download=1")}><Download className="size-3.5" /> JPG</a>
              {format === "story" ? "1080×1920" : format === "square" ? "1080×1080" : "1080×1350"} · v{slide.version} · pregled kako ga vidi publika
            </div>
          </div>
          <SlideEditor key={slide.id + ":" + slide.version} slide={slide} onPreview={setPreview} />
        </div>
      )}
    </div>
  );
}

function SlideStrip({ slides, active, onSelect, conceptId, format, livePreview }: { slides: CarouselSlide[]; active: string; onSelect: (id: string) => void; conceptId: string; format: string; livePreview?: string | null }) {
  const { renderKey, reload } = useWS();
  const toast = useToast();
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {slides.map((s) => (
        <button key={s.id} onClick={() => onSelect(s.id)} className={cx("relative shrink-0 overflow-hidden rounded-lg border-2 transition", s.id === active ? "border-lime" : "border-transparent opacity-75 hover:opacity-100")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.id === active && livePreview ? livePreview : slideSrc(s.id, s.version, renderKey)} alt={`Slajd ${s.order + 1}`} loading="lazy" className={cx("w-28 bg-panel object-cover", RATIO[format])} />
          {s.id === active && livePreview && <span className="absolute bottom-1.5 right-1.5 rounded bg-lime px-1 py-0.5 text-[9px] font-bold uppercase text-on-accent">uživo</span>}
          <span className="absolute left-1.5 top-1.5 rounded bg-ink/80 px-1.5 py-0.5 text-[10px] font-semibold">{s.order + 1}</span>
        </button>
      ))}
      <button
        onClick={async () => {
          try {
            await api(`/api/concepts/${conceptId}/slides`, { method: "POST", json: { format, layout: "statement", headline: "Novi slajd" } });
            toast("Slajd dodan");
            reload();
          } catch (e) {
            toast((e as Error).message, "err");
          }
        }}
        className={cx("grid w-28 shrink-0 place-items-center rounded-lg border-2 border-dashed border-line-strong text-subtle hover:border-lime hover:text-lime", RATIO[format])}
      >
        <Plus className="size-5" />
      </button>
    </div>
  );
}

function SlideEditor({ slide, onPreview }: { slide: CarouselSlide; onPreview: (u: string | null) => void }) {
  const { data, reload, run, running, renderKey } = useWS();
  const toast = useToast();
  const [c, setC] = useState<SlideContent>({ layout: slide.layout, kicker: slide.kicker, headline: slide.headline, body: slide.body, ctaText: slide.ctaText, productAssetId: slide.productAssetId, backgroundImageId: slide.backgroundImageId, style: slide.style, showDemoBadge: slide.showDemoBadge });
  const [preview, setPreview] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(c) !== JSON.stringify({ layout: slide.layout, kicker: slide.kicker, headline: slide.headline, body: slide.body, ctaText: slide.ctaText, productAssetId: slide.productAssetId, backgroundImageId: slide.backgroundImageId, style: slide.style, showDemoBadge: slide.showDemoBadge });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const [renderMs, setRenderMs] = useState(0);
  const packshots = data.assets.filter((a) => a.kind === "packshot");
  const concept = data.concepts.find((x) => x.id === slide.conceptId)!;
  const bgs = data.images.filter((i) => i.conceptId === slide.conceptId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const checks = data.checks.filter((x) => x.slideId === slide.id && x.status !== "PASS");

  useEffect(() => {
    onPreview(preview);
  }, [preview, onPreview]);
  useEffect(() => {
    if (!dirty) {
      setPreview(null);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      inflight.current?.abort();
      const ac = new AbortController();
      inflight.current = ac;
      setPreviewing(true);
      const t0 = performance.now();
      try {
        const res = await fetch(`/api/slides/${slide.id}/preview`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(c), signal: ac.signal });
        if (!res.ok) throw new Error((await res.json()).error);
        setWarnings(JSON.parse(decodeURIComponent(res.headers.get("x-layout-warnings") ?? "%5B%5D")));
        const blob = await res.blob();
        if (ac.signal.aborted) return;
        setRenderMs(Math.round(performance.now() - t0));
        const url = URL.createObjectURL(blob);
        setPreview((old) => {
          if (old) URL.revokeObjectURL(old);
          return url;
        });
      } catch (e) {
        if ((e as Error).name !== "AbortError") toast((e as Error).message, "err");
      } finally {
        if (inflight.current === ac) setPreviewing(false);
      }
    }, 250);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [c, dirty, slide.id, toast]);

  const saveVersion = async () => {
    setSaving(true);
    try { await api(`/api/slides/${slide.id}`, { method: "PATCH", json: c }); toast(`Spremljeno kao v${slide.version + 1}`); reload(); } catch (e) { toast((e as Error).message, "err"); } finally { setSaving(false); }
  };
  const set = (k: keyof SlideContent) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setC({ ...c, [k]: e.target.value || (k === "productAssetId" || k === "backgroundImageId" ? null : "") });
  return (
    <div className="space-y-3" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (dirty && !saving) saveVersion(); } }}>
      {(previewing || dirty) && (
        <div className="flex items-center gap-2 text-[12px] text-review">
          <span className={cx("size-1.5 rounded-full bg-lime", previewing && "animate-pulse")} />
          {previewing ? "Renderiram uživo…" : `Uživo u pregledu${renderMs ? ` · render ${renderMs} ms` : ""} · nespremljeno (Ctrl+S sprema verziju)`}
        </div>
      )}
      {warnings.length > 0 && <Notice tone="warn">{warnings.join(" ")}</Notice>}
      {checks.length > 0 && !dirty && (
        <div className="space-y-1 rounded-xl border border-review/20 bg-review/5 p-3">
          {checks.map((ch) => <div key={ch.id} className="text-[12px] text-review">{ch.status === "FAIL" ? "✕" : "◐"} {ch.label}: {ch.details}</div>)}
        </div>
      )}
      <Card className="h-fit">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-lime">Slajd {slide.order + 1} · {concept.title}</div>
          </div>
          <Button size="sm" variant="ghost" aria-label="Obriši slajd" icon={<Trash2 className="size-3.5" />} onClick={async () => { if (confirm("Obrisati slajd?")) { await api(`/api/slides/${slide.id}`, { method: "DELETE" }); reload(); } }} />
        </div>
        <div className="space-y-3.5 p-5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Layout"><Select value={c.layout} onChange={set("layout")}>{LAYOUTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Vizualni stil"><Select value={c.style} onChange={set("style")}>{STYLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          </div>
          <Field label="Kicker"><Input value={c.kicker} onChange={set("kicker")} /><AiAssist campaignId={slide.campaignId} field="kicker" text={c.kicker} onApply={(t) => setC({ ...c, kicker: t })} /></Field>
          <Field label="Naslov" hint={`${c.headline.split(/\s+/).filter(Boolean).length} riječi · preporuka ≤ 8`}><Textarea className="min-h-16" value={c.headline} onChange={set("headline")} /><AiAssist campaignId={slide.campaignId} field="headline" text={c.headline} onApply={(t) => setC({ ...c, headline: t })} /></Field>
          <Field label="Tekst" hint={c.layout === "checklist" ? "Jedna stavka po retku (najviše 5)." : c.layout === "product" ? "Samo provjerene činjenice sa službene stranice — QA ih uspoređuje s izvorom." : undefined}>
            <Textarea value={c.body} onChange={set("body")} />
            <AiAssist campaignId={slide.campaignId} field="body" text={c.body} onApply={(t) => setC({ ...c, body: t })} />
          </Field>
          {c.layout === "cta" && <Field label="CTA gumb"><Input value={c.ctaText} onChange={set("ctaText")} /><AiAssist campaignId={slide.campaignId} field="cta" text={c.ctaText} onApply={(t) => setC({ ...c, ctaText: t })} /></Field>}
          <Field label="Službeni packshot (sloj)" hint="Ambalaža se nikad ne generira — samo nepromijenjeni službeni asset.">
            <Select value={c.productAssetId ?? ""} onChange={set("productAssetId")}>
              <option value="">— bez proizvoda —</option>
              {packshots.map((a) => <option key={a.id} value={a.id}>{a.fileName}{a.official ? "" : " (NIJE službeno)"}</option>)}
            </Select>
          </Field>
          <Field label="Pozadina">
            <Select value={c.backgroundImageId ?? ""} onChange={set("backgroundImageId")}>
              <option value="">— čista boja palete —</option>
              {bgs.map((b, i) => <option key={b.id} value={b.id}>{i === 0 ? "Najnovija · " : ""}{b.mode === "live" ? "AI" : "proceduralna"} · {new Date(b.createdAt).toLocaleTimeString("hr-HR")}</option>)}
            </Select>
          </Field>
          {data.campaign.isDemo && <label className="flex items-center gap-2 text-[13px] text-muted"><input type="checkbox" className="accent-lime" checked={c.showDemoBadge} onChange={(e) => setC({ ...c, showDemoBadge: e.target.checked })} /> Prikaži oznaku „Demo · nije odobreno”</label>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="primary" disabled={!dirty} loading={saving} icon={<Save className="size-4" />} onClick={saveVersion}>Spremi verziju</Button>
            {dirty && <Button variant="ghost" onClick={() => setC({ layout: slide.layout, kicker: slide.kicker, headline: slide.headline, body: slide.body, ctaText: slide.ctaText, productAssetId: slide.productAssetId, backgroundImageId: slide.backgroundImageId, style: slide.style, showDemoBadge: slide.showDemoBadge })}>Poništi</Button>}
            <Button loading={running.has(`image_generation::${slide.id}`)} icon={<RefreshCw className="size-4" />} onClick={() => run("image_generation", { slideId: slide.id })}>
              Nova pozadina za slajd
            </Button>
          </div>
          {slide.history.length > 0 && (
            <div className="border-t border-line pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-muted"><History className="size-3.5" /> Verzije</div>
              <div className="max-h-48 space-y-1 overflow-auto">
                {[...slide.history].reverse().map((h) => (
                  <div key={h.version} className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[12px] hover:bg-raised">
                    <span className="min-w-0 truncate"><Badge>v{h.version}</Badge> <span className="text-muted">{h.headline}</span></span>
                    <span className="flex shrink-0 items-center gap-2 text-subtle">
                      {new Date(h.savedAt).toLocaleTimeString("hr-HR")}
                      <button className="text-lime hover:underline" onClick={async () => { await api(`/api/slides/${slide.id}/restore`, { method: "POST", json: { version: h.version } }); toast(`Vraćeno na v${h.version}`); reload(); }}>Vrati</button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center gap-1.5 border-t border-line pt-3 text-[11.5px] text-subtle">
            <ImageIcon className="size-3.5" /> Upload novog packshota: Product research → proizvod → „Učitaj datoteke”.
          </div>
        </div>
      </Card>
    </div>
  );
}
