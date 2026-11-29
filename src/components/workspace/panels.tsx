"use client";
import { useState } from "react";
import { CaptionTools } from "./caption-tools";
import { ProductDiscovery } from "../product-discovery";
import { IfFeature } from "../features";
import { Check, RefreshCw, Sparkles, X } from "lucide-react";
import type { ContentConcept } from "@/lib/domain/schemas";
import { AddProductForm, IntelligenceView, ProductCard, SourcesCard } from "@/components/brand-parts";
import { api, Badge, Button, Card, CardHeader, Empty, Field, Input, ModeBadge, Notice, Select, Textarea, cx, useReviewer, useToast } from "@/components/ui";
import { slideSrc, useWS } from "./context";
import { PhonePreview } from "./ig-preview";
import { AiAssist } from "./ai-assist";

/* ───────── 01 Brief ───────── */
export function BriefPanel() {
  const { data, reload } = useWS();
  const [b, setB] = useState(data.campaign.brief);
  const [name, setName] = useState(data.campaign.name);
  const [productIds, setProductIds] = useState(data.campaign.productIds);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const set = (k: keyof typeof b) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setB({ ...b, [k]: e.target.value });
  const out = data.runs.find((r) => r.stage === "briefing" && r.status === "succeeded")?.output as { warnings?: string[] } | undefined;
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
      <Card className="space-y-4 p-5">
        <Field label="Naziv kampanje"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Kampanjski cilj *"><Textarea value={b.objective} onChange={set("objective")} /></Field>
          <Field label="Ciljana publika *"><Textarea value={b.audience} onChange={set("audience")} /></Field>
          <Field label="Tržište / jezik"><Input value={b.market} onChange={set("market")} /></Field>
          <Field label="Ton"><Input value={b.tone} onChange={set("tone")} /></Field>
        </div>
        <Field label="Audience insight"><Textarea value={b.insight} onChange={set("insight")} /></Field>
        <Field label="Obvezna ograničenja"><Textarea value={b.constraints} onChange={set("constraints")} /></Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Formati">
            <div className="flex flex-wrap gap-3 pt-1">
              {(["feed", "square", "story"] as const).map((f) => (
                <label key={f} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" className="accent-lime" checked={b.formats.includes(f)} onChange={(e) => setB({ ...b, formats: e.target.checked ? [...b.formats, f] : b.formats.filter((x) => x !== f) })} />
                  {f}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Vizualni stil">
            <Select value={b.visualStyle} onChange={set("visualStyle")}>
              <option value="editorial-dark">Editorial dark</option>
              <option value="lime-pop">Accent pop</option>
              <option value="mono-minimal">Mono minimal</option>
            </Select>
          </Field>
        </div>
        <Field label="Proizvodi u kampanji">
          <div className="flex flex-wrap gap-2 pt-1">
            {data.allProducts.map((p) => (
              <button type="button" key={p.id} onClick={() => setProductIds(productIds.includes(p.id) ? productIds.filter((x) => x !== p.id) : [...productIds, p.id])} className={cx("rounded-lg border px-3 py-1.5 text-[13px]", productIds.includes(p.id) ? "border-lime/50 bg-lime/10 text-lime" : "border-line-strong text-muted")}>
                {p.name}
              </button>
            ))}
          </div>
        </Field>
        <div className="flex justify-end">
          <Button variant="primary" loading={saving} onClick={async () => {
            setSaving(true);
            try { await api(`/api/campaigns/${data.campaign.id}`, { method: "PATCH", json: { name, brief: b, productIds } }); toast("Brief spremljen — zavisne faze označene kao zastarjele"); await reload(); } catch (e) { toast((e as Error).message, "err"); } finally { setSaving(false); }
          }}>Spremi brief</Button>
        </div>
      </Card>
      <Card className="h-fit">
        <CardHeader title="Validacija briefa" subtitle="Faza provjerava obavezna i preporučena polja." />
        <div className="space-y-2 p-5 text-[13px]">
          {out?.warnings?.length ? out.warnings.map((w, i) => <Notice key={i} tone="warn">{w}</Notice>) : <div className="text-muted">{data.campaign.stages.briefing ? "Nema upozorenja." : "Pokreni fazu za validaciju."}</div>}
        </div>
      </Card>
    </div>
  );
}

/* ───────── 02 Brand research ───────── */
export function BrandResearchPanel() {
  const { data, reload } = useWS();
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <IntelligenceView intel={data.brand.intelligence} sources={data.sources} />
      </Card>
      <SourcesCard brandId={data.brand.id} sources={data.sources} onChange={reload} />
    </div>
  );
}

/* ───────── 03 Products ───────── */
export function ProductsPanel() {
  const { data, reload } = useWS();
  return (
    <div className="space-y-4">
      <Notice tone="info">Činjenice o proizvodu izvlače se deterministički sa službene stranice: najprije iz strukturiranih podataka (JSON-LD), a ako ih nema, iz HTML-a (naziv, slika, sastojci, tablica hranjivih vrijednosti). Svaka vrijednost ima izvor i lokaciju. AI ne generira nutritivne vrijednosti ni svojstva proizvoda.</Notice>
      <CampaignProductPicker />
      {data.products.map((p) => <ProductCard key={p.id} product={p} assets={data.assets} sources={data.sources} onChange={reload} />)}
      <ProductDiscovery
        brandId={data.brand.id}
        website={data.brand.website}
        compact
        onAdded={async (ids) => {
          if (!ids.length) return;
          await api(`/api/campaigns/${data.campaign.id}`, { method: "PATCH", json: { productIds: [...new Set([...data.campaign.productIds, ...ids])] } });
          await reload();
        }}
      />
      <Card className="p-5"><AddProductForm brandId={data.brand.id} onDone={reload} /></Card>
    </div>
  );
}

/** Products of the brand that are not in this campaign yet — one click adds them (the stage needs at least one). */
function CampaignProductPicker() {
  const { data, reload } = useWS();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const missing = data.allProducts.filter((p) => !data.campaign.productIds.includes(p.id));
  // a product without a page URL, or whose page could not be researched, gives the stage nothing to work with
  const isBroken = (p: (typeof missing)[number]) => !p.url || p.researchStatus === "failed" || /\.(png|jpe?g|webp|gif|pdf)(\?|$)/i.test(p.url);
  const good = missing.filter((p) => !isBroken(p));
  const broken = missing.filter(isBroken);
  if (!missing.length) return data.products.length ? null : <Empty title="Kampanja nema proizvoda">Pronađi proizvode na stranici brenda ispod; dodani proizvodi odmah ulaze u kampanju.</Empty>;
  const addIds = async (ids: string[]) => {
    setBusy(true);
    try {
      await api(`/api/campaigns/${data.campaign.id}`, { method: "PATCH", json: { productIds: [...new Set([...data.campaign.productIds, ...ids])] } });
      toast(`${ids.length} proizvod${ids.length === 1 ? "" : "a"} dodano u kampanju — pokreni fazu ponovno.`);
      await reload();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={cx("rounded-2xl border p-4", data.products.length ? "border-line bg-panel" : "border-review/40 bg-review/[0.06]")}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-[13.5px] font-medium">{data.products.length ? "Brend ima još proizvoda koji nisu u kampanji" : "Kampanja nema odabranih proizvoda — odaberi ih iz brenda"}</span>
        {good.length > 0 && <Button size="sm" variant="primary" className="ml-auto" loading={busy} onClick={() => addIds(good.map((p) => p.id))}>Dodaj sve ispravne ({good.length})</Button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {good.map((p) => (
          <button key={p.id} type="button" disabled={busy} onClick={() => addIds([p.id])} className="rounded-lg border border-line-strong px-2.5 py-1 text-[12.5px] text-muted hover:border-lime/50 hover:text-lime">
            + {p.name}
          </button>
        ))}
      </div>
      {broken.length > 0 && (
        <div className="mt-3 rounded-xl border border-fail/25 bg-fail/[0.05] p-2.5 text-[12.5px]">
          <div className="mb-1.5 text-fail">Neispravni proizvodi (nema stranice proizvoda ili je istraživanje palo). Ukloni ih na stranici brenda ili im upiši URL stranice proizvoda:</div>
          <div className="flex flex-wrap gap-1.5">
            {broken.map((p) => (
              <a key={p.id} href={`/brands/${data.brand.id}`} className="rounded-lg border border-fail/30 px-2.5 py-1 text-muted hover:text-fail">
                {p.name} · {!p.url ? "bez URL-a" : /\.(png|jpe?g|webp|gif|pdf)/i.test(p.url) ? "URL je slika" : "stranica bez podataka"}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────── 04 Strategy ───────── */
const FUNNEL: Record<string, string> = { awareness: "Awareness", consideration: "Consideration", conversion: "Conversion", retention: "Retention", engagement: "Engagement" };

export function StrategyPanel() {
  const { data, run, running } = useWS();
  const [instruction, setInstruction] = useState("");
  if (!data.concepts.length) return <Empty title="Još nema koncepata">Pokreni fazu za generiranje tri različita koncepta.</Empty>;
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 md:flex-row">
        <Input placeholder="Dodatna uputa za regeneraciju (npr. „više edukativno, manje prodajno”)" value={instruction} onChange={(e) => setInstruction(e.target.value)} />
        <Button loading={running.has("strategy")} icon={<Sparkles className="size-4" />} onClick={() => { if (confirm("Regenerirati SVA tri koncepta? Postojeći koncepti, captioni i slajdovi bit će zamijenjeni.")) run("strategy", { instruction: instruction || undefined }); }}>
          Regeneriraj sve
        </Button>
      </div>
      <div className="grid gap-4 2xl:grid-cols-3">
        {data.concepts.map((c) => <ConceptCard key={c.id + c.version} concept={c} instruction={instruction} />)}
      </div>
    </div>
  );
}

function ConceptCard({ concept, instruction }: { concept: ContentConcept; instruction: string }) {
  const { data, reload, run, running, renderKey } = useWS();
  const [edit, setEdit] = useState(false);
  const [c, setC] = useState(concept);
  const [reviewer, setReviewer] = useReviewer();
  const toast = useToast();
  const products = data.products.filter((p) => concept.productIds.includes(p.id));
  const save = async () => {
    try {
      await api(`/api/concepts/${concept.id}`, { method: "PATCH", json: { ...c, hashtags: typeof c.hashtags === "string" ? (c.hashtags as string).split(/\s+/).filter(Boolean) : c.hashtags } });
      toast("Koncept spremljen (nova verzija; odobrenje poništeno)");
      setEdit(false);
      reload();
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };
  const decide = async (decision: "approved" | "rejected" | "draft") => {
    try {
      await api(`/api/concepts/${concept.id}/decision`, { method: "POST", json: { decision, reviewer } });
      toast(decision === "approved" ? "Koncept odobren" : decision === "rejected" ? "Koncept odbijen" : "Vraćeno u nacrt");
      reload();
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };
  const field = (k: keyof ContentConcept, label: string, area?: boolean) =>
    edit ? (
      <Field label={label}>
        {area ? <Textarea value={String(c[k] ?? "")} onChange={(e) => setC({ ...c, [k]: e.target.value })} /> : <Input value={String(c[k] ?? "")} onChange={(e) => setC({ ...c, [k]: e.target.value })} />}
      </Field>
    ) : (
      <div>
        <div className="text-[11px] font-medium uppercase tracking-wide text-subtle">{label}</div>
        <div className="mt-0.5 text-[13.5px] leading-relaxed">{String(concept[k] ?? "") || "—"}</div>
      </div>
    );
  return (
    <Card className={cx(concept.status === "approved" && "border-pass/30", concept.status === "rejected" && "opacity-60")}>
      <div className="flex items-start justify-between gap-2 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap gap-1.5">
            <Badge tone="lime">0{concept.order + 1} · {FUNNEL[concept.funnelStage]}</Badge>
            <Badge>{concept.format}</Badge>
            <ModeBadge mode={concept.origin} />
            {concept.status === "approved" && <Badge tone="pass">Odobreno</Badge>}
            {concept.status === "rejected" && <Badge tone="fail">Odbijeno</Badge>}
          </div>
          {edit ? <Input value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} /> : <h3 className="font-display text-lg font-semibold">{concept.title}</h3>}
        </div>
        <span className="text-[11px] text-subtle">v{concept.version}</span>
      </div>
      {(() => {
        const covers = data.slides.filter((s) => s.conceptId === concept.id && s.format === (data.campaign.brief.formats[0] ?? "feed")).sort((a, b) => a.order - b.order);
        return covers.length ? (
          <div className="flex gap-2 overflow-x-auto border-b border-line bg-ink/30 px-5 py-3">
            {covers.map((s) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={s.id} src={slideSrc(s.id, s.version, renderKey)} alt="" loading="lazy" className="aspect-[4/5] w-20 shrink-0 rounded-md object-cover ring-1 ring-line" />
            ))}
          </div>
        ) : null;
      })()}
      <div className="space-y-3 p-5">
        {field("marketingObjective", "Marketing objective", true)}
        {field("targetAudience", "Target audience", true)}
        {edit ? (
          <Field label="Funnel stage">
            <Select value={c.funnelStage} onChange={(e) => setC({ ...c, funnelStage: e.target.value as ContentConcept["funnelStage"] })}>{Object.entries(FUNNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
        ) : null}
        {field("creativeConcept", "Creative concept", true)}
        {field("hook", "Hook")}
        {field("keyMessage", "Key message", true)}
        {edit && (
          <Field label="Format">
            <Select value={c.format} onChange={(e) => setC({ ...c, format: e.target.value as ContentConcept["format"] })}><option value="single">single</option><option value="carousel">carousel</option><option value="story">story</option></Select>
          </Field>
        )}
        {field("cta", "CTA")}
        {field("kpi", "KPI (hipoteza)")}
        {field("visualConcept", "Vizualni koncept", true)}
        {edit ? (
          <Field label="Hashtagovi"><Input value={Array.isArray(c.hashtags) ? c.hashtags.join(" ") : String(c.hashtags)} onChange={(e) => setC({ ...c, hashtags: e.target.value.split(/\s+/).filter(Boolean) })} /></Field>
        ) : (
          <div className="flex flex-wrap gap-1">{concept.hashtags.map((h) => <span key={h} className="text-[12.5px] text-lime">{h}</span>)}</div>
        )}
        <div className="text-[12px] text-muted">Proizvodi: {products.map((p) => p.name).join(", ") || "—"}</div>
        {concept.claims.length > 0 && (
          <div className="rounded-lg border border-line bg-ink/40 p-3">
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-subtle">Tvrdnje i izvori</div>
            {concept.claims.map((cl, i) => (
              <div key={i} className="text-[12.5px]">
                • {cl.text} <span className={cl.sourceIds.length ? "text-pass" : "text-review"}>{cl.sourceIds.length ? `(${cl.sourceIds.length} izvor)` : "(bez izvora)"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
        {edit ? (
          <>
            <Button size="sm" variant="primary" onClick={save}>Spremi</Button>
            <Button size="sm" variant="ghost" onClick={() => { setC(concept); setEdit(false); }}>Odustani</Button>
          </>
        ) : (
          <>
            <Button size="sm" onClick={() => setEdit(true)}>Uredi</Button>
            <Button size="sm" variant="ghost" loading={running.has(`strategy:${concept.id}:`)} icon={<RefreshCw className="size-3.5" />} onClick={() => run("strategy", { conceptId: concept.id, instruction: instruction || undefined })}>Regeneriraj</Button>
            <div className="ml-auto flex items-center gap-1.5">
              <Input placeholder="Odobravatelj" value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="h-8 w-32 text-[12.5px]" />
              {concept.status !== "approved" && <Button size="sm" icon={<Check className="size-3.5" />} onClick={() => decide("approved")}>Odobri</Button>}
              {concept.status !== "rejected" && <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => decide("rejected")} aria-label="Odbij" />}
              {concept.status !== "draft" && <Button size="sm" variant="ghost" onClick={() => decide("draft")}>Nacrt</Button>}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

/* ───────── 05 Copywriting ───────── */
export function CopyPanel() {
  const { data } = useWS();
  const active = data.concepts.filter((c) => c.status !== "rejected");
  if (!active.length) return <Empty title="Nema koncepata">Najprije dovrši Content strategy.</Empty>;
  return <div className="grid gap-4">{active.map((c) => <CaptionEditor key={c.id} concept={c} />)}</div>;
}

function CaptionEditor({ concept }: { concept: ContentConcept }) {
  const { data, reload, run, running } = useWS();
  const cap = data.captions[concept.id];
  const history = data.captionHistory.filter((h) => h.conceptId === concept.id);
  const [text, setText] = useState(cap?.text ?? "");
  const [tags, setTags] = useState(cap?.hashtags.join(" ") ?? concept.hashtags.join(" "));
  const [alt, setAlt] = useState(cap?.altText ?? "");
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const { renderKey } = useWS();
  const fmt = data.campaign.brief.formats[0] ?? "feed";
  const cover = data.slides.filter((s) => s.conceptId === concept.id && s.format === fmt).sort((a, b) => a.order - b.order);
  const [idx, setIdx] = useState(0);
  const dirty = text !== (cap?.text ?? "") || tags !== (cap?.hashtags.join(" ") ?? concept.hashtags.join(" ")) || alt !== (cap?.altText ?? "");
  const save = async () => {
    setSaving(true);
    try { await api(`/api/concepts/${concept.id}/caption`, { method: "POST", json: { text, hashtags: tags.split(/\s+/).filter(Boolean), altText: alt } }); toast("Spremljeno kao nova verzija"); reload(); } catch (e) { toast((e as Error).message, "err"); } finally { setSaving(false); }
  };
  return (
    <Card onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (dirty) save(); } }}>
      <CardHeader
        eyebrow={`0${concept.order + 1} · ${concept.format}`}
        title={concept.title}
        subtitle={cap ? <span className="inline-flex items-center gap-2">v{cap.version} · <ModeBadge mode={cap.origin} /> · {text.length} znakova</span> : "Caption još nije generiran"}
        actions={<Button size="sm" loading={running.has(`copywriting:${concept.id}:`)} icon={<Sparkles className="size-3.5" />} onClick={() => run("copywriting", { conceptId: concept.id })}>Regeneriraj copy</Button>}
      />
      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-3">
        {dirty && <div className="flex items-center gap-2 text-[12px] text-review"><span className="size-1.5 animate-pulse rounded-full bg-lime" /> Uživo u pregledu · nespremljeno (Ctrl+S sprema)</div>}
        <Field label="Caption" hint={`${text.length} / 2200 znakova · Instagram prikazuje ~125 znakova prije „više”`}><Textarea className="min-h-56" value={text} onChange={(e) => setText(e.target.value)} /><AiAssist campaignId={data.campaign.id} field="caption" text={text} onApply={setText} /></Field>
        <Field label="Hashtagovi"><Input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
        <IfFeature k="captionTools"><CaptionTools conceptId={concept.id} text={text} tags={tags} onApplyText={setText} onApplyTags={setTags} /></IfFeature>
        <Field label="Alt tekst (pristupačnost)"><Textarea value={alt} onChange={(e) => setAlt(e.target.value)} /><AiAssist campaignId={data.campaign.id} field="alt" text={alt} onApply={setAlt} /></Field>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Select className="h-8 w-56 text-[12.5px]" value="" onChange={(e) => {
            const h = history.find((x) => x.id === e.target.value);
            if (h) { setText(h.text); setTags(h.hashtags.join(" ")); setAlt(h.altText); }
          }}>
            <option value="">Povijest verzija ({history.length})…</option>
            {history.map((h) => <option key={h.id} value={h.id}>v{h.version} · {h.origin} · {new Date(h.createdAt).toLocaleString("hr-HR")}</option>)}
          </Select>
          <Button size="sm" variant="primary" disabled={!dirty} loading={saving} onClick={save}>Spremi verziju</Button>
        </div>
      </div>
      <div>
        {cover.length ? (
          <PhonePreview
            images={cover.map((s) => slideSrc(s.id, s.version, renderKey))}
            format={fmt}
            handle={data.brand.instagramHandle}
            caption={[text, tags].filter(Boolean).join("\n\n")}
            index={Math.min(idx, cover.length - 1)}
            onIndex={setIdx}
            demo={data.campaign.isDemo}
          />
        ) : (
          <div className="grid h-full min-h-40 place-items-center rounded-xl border border-dashed border-line-strong p-4 text-center text-[12.5px] text-subtle">Pregled u mobitelu pojavit će se nakon faze Carousel generation.</div>
        )}
      </div>
      </div>
    </Card>
  );
}

/* ───────── 06 Image generation ───────── */
export function ImagesPanel() {
  const { data, run, running, renderKey } = useWS();
  const active = data.concepts.filter((c) => c.status !== "rejected");
  if (!active.length) return <Empty title="Nema koncepata">Najprije dovrši Content strategy.</Empty>;
  return (
    <div className="space-y-4">
      <Notice tone="info">
        Image model generira samo pozadinu/scenu — prompt izričito zabranjuje proizvode, ambalažu, logotipe i tekst. Službeni packshot dodaje se kao nepromijenjen sloj u Creative Studiju, pa identitet proizvoda ne ovisi o modelu.
        {` Trenutno: ${data.providers.image.label}.`}
      </Notice>
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {active.map((c) => {
          const imgs = data.images.filter((i) => i.conceptId === c.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          const latest = imgs[0];
          const prompt = latest ? data.prompts.find((p) => p.id === latest.promptId) : null;
          return (
            <Card key={c.id}>
              <CardHeader eyebrow={`0${c.order + 1}`} title={c.title} actions={<Button size="sm" loading={running.has(`image_generation:${c.id}:`)} icon={<RefreshCw className="size-3.5" />} onClick={() => run("image_generation", { conceptId: c.id })}>Generiraj</Button>} />
              <div className="space-y-3 p-5">
                {latest ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/images/${latest.id}?k=${renderKey}`} alt="" className="aspect-[2/3] w-full rounded-lg border border-line object-cover" />
                ) : (
                  <div className="grid aspect-[2/3] place-items-center rounded-lg border border-dashed border-line-strong text-sm text-subtle">Nema pozadine</div>
                )}
                {latest && (
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-subtle">
                    <ModeBadge mode={latest.mode} /> {latest.provider} · {latest.model} · {latest.width}×{latest.height} · {imgs.length} verzija
                  </div>
                )}
                {prompt && (
                  <details className="text-[12px]">
                    <summary className="cursor-pointer text-muted">Prompt ({prompt.templateId}@{prompt.templateVersion})</summary>
                    <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-ink p-3 font-mono text-[11.5px] text-muted">{prompt.user}</pre>
                  </details>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
