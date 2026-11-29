"use client";
import { useEffect, useState } from "react";
import { AtSign, CheckCircle2, Clock, ExternalLink, Globe, Loader2, Sparkles, Timer, XCircle } from "lucide-react";
import { api, Badge, Button, Card, Field, Input, Notice, Textarea, useToast } from "./ui";

export type Palette = { background: string; surface: string; accent: string; text: string; muted: string; confirmedBySource?: boolean };

export type BrandFormValue = {
  name: string;
  instagramHandle: string;
  website: string;
  market: string;
  targetAudience: string;
  productsText: string;
  campaignGoal: string;
  toneOfVoice: string;
  competitors: string[];
  visualReferences: string[];
  avoidWords: string[];
  brandHashtags: string[];
  /** set only when the AI autofill was applied */
  palette?: Palette;
  intelligence?: unknown;
};

export const emptyBrand: BrandFormValue = {
  name: "", instagramHandle: "", website: "", market: "Hrvatska", targetAudience: "", productsText: "", campaignGoal: "", toneOfVoice: "",
  competitors: [], visualReferences: [], avoidWords: [], brandHashtags: [],
};

type Fact = { text: string; kind: "verified_fact" | "observation" | "assumption" | "recommendation"; source: string };
type AutofillResponse = {
  suggestion: Omit<BrandFormValue, "palette"> & { palette: Palette; intelligence: unknown };
  analysis: {
    description: string;
    paletteReasoning: string;
    contentPillars: string[];
    instagram: { summary: string; tone: string; themes: string[]; visualStyle: string };
    recommendations: string[];
    facts: Fact[];
    limitations: string[];
  };
  sources: { url: string; ok: boolean; status: number | null; title: string; error?: string }[];
  siteWarnings?: string[];
  run: { provider: string; model: string; mode: string; attempts: number; ms: number; template: string };
};

const KIND: Record<Fact["kind"], [string, "pass" | "info" | "review" | "lime"]> = {
  verified_fact: ["Provjereno", "pass"],
  observation: ["Zapažanje", "info"],
  assumption: ["Pretpostavka", "review"],
  recommendation: ["Preporuka", "lime"],
};

const lines = (s: string) => s.split(/\n|,(?=\s*\S)/).map((x) => x.trim()).filter(Boolean);

const fmtS = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Client-side progress for the autofill request: phases + elapsed + ETA (expected time depends on the active provider). */
function AutofillProgress({ startedAt, expectedMs, hasWebsite }: { startedAt: number; expectedMs: number; hasWebsite: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 300);
    return () => clearInterval(h);
  }, []);
  const elapsed = now - startedAt;
  const frac = Math.min(0.96, elapsed / expectedMs);
  const crawlMs = hasWebsite ? 4000 : 0;
  const steps = [
    ...(hasWebsite ? [{ label: "Čitam web-stranicu i „O nama”", until: crawlMs }] : []),
    { label: "AI analizira brend", until: expectedMs * 0.85 },
    { label: "Popunjavam profil i paletu", until: Infinity },
  ];
  const cur = steps.findIndex((st) => elapsed < st.until);
  return (
    <div className="mt-4 rounded-xl border border-info/30 bg-info/[0.05] p-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <Loader2 className="size-4 animate-spin text-info" />
        <span className="flex-1 text-[13.5px] font-medium">{steps[cur === -1 ? steps.length - 1 : cur].label}…</span>
        <span className="flex items-center gap-1 text-[12px] tabular-nums text-muted"><Timer className="size-3.5" /> {fmtS(elapsed)}</span>
        <span className="flex items-center gap-1 text-[12px] tabular-nums text-muted"><Clock className="size-3.5" /> {elapsed < expectedMs ? `~${fmtS(expectedMs - elapsed)}` : "još malo…"}</span>
        <span className="font-display text-[17px] font-semibold tabular-nums">{Math.round(frac * 100)}%</span>
      </div>
      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-raised">
        <div className="h-full rounded-full bg-gradient-to-r from-lime/70 to-lime transition-[width] duration-300" style={{ width: `${Math.max(3, frac * 100)}%` }} />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {steps.map((st, i) => (
          <span key={st.label} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px] ${i < cur || cur === -1 ? "border-pass/30 bg-pass/10 text-pass" : i === cur ? "border-info/40 bg-info/10 text-info" : "border-line text-subtle"}`}>
            {i < cur ? <CheckCircle2 className="size-3" /> : i === cur ? <Loader2 className="size-3 animate-spin" /> : i + 1} {st.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function AutofillPanel({ initial, onApply }: { initial: Pick<BrandFormValue, "name" | "website" | "instagramHandle">; onApply: (r: AutofillResponse) => void }) {
  const toast = useToast();
  const [q, setQ] = useState({ name: initial.name, website: initial.website, instagramHandle: initial.instagramHandle, instagramNotes: "", extraNotes: "" });
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [expectedMs, setExpectedMs] = useState(20_000);
  const [res, setRes] = useState<AutofillResponse | null>(null);
  useEffect(() => {
    fetch("/api/system/status")
      .then((r) => r.json())
      .then((st: { text?: { provider?: string } }) => {
        const p = st.text?.provider ?? "";
        setExpectedMs(({ pollinations: 30_000, gemini: 14_000, groq: 9_000, anthropic: 50_000, mock: 4_000 } as Record<string, number>)[p] ?? 20_000);
      })
      .catch(() => undefined);
  }, []);
  const [open, setOpen] = useState(false);

  const run = async () => {
    setBusy(true);
    setStartedAt(Date.now());
    try {
      const r = await api<AutofillResponse>("/api/brands/autofill", { method: "POST", json: q });
      setRes(r);
      onApply(r);
      toast(`AI je popunio profil (${r.run.provider} · ${(r.run.ms / 1000).toFixed(0)} s). Provjeri i spremi.`);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-6 border-lime/30 bg-lime/[0.03] p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-lime">
            <Sparkles className="size-3.5" /> AI istraživanje brenda
          </div>
          <h3 className="font-display text-[17px] font-semibold tracking-tight">Upiši web-stranicu i Instagram, AI popunjava sve ostalo</h3>
          <p className="mt-0.5 text-[13px] text-muted">AI čita stranicu (naslovnica i „O nama”), boje i opise te predlaže publiku, ton, cilj, hashtagove, zabranjene izraze i paletu. Sve možeš urediti prije spremanja.</p>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Web-stranica / webshop">
          <div className="relative">
            <Globe className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <Input className="pl-9" value={q.website} onChange={(e) => setQ({ ...q, website: e.target.value })} placeholder="gymbeam.hr" />
          </div>
        </Field>
        <Field label="Instagram profil">
          <div className="relative">
            <AtSign className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <Input className="pl-9" value={q.instagramHandle} onChange={(e) => setQ({ ...q, instagramHandle: e.target.value })} placeholder="@gymbeamhr" />
          </div>
        </Field>
        <Field label="Naziv (opcionalno)">
          <Input value={q.name} onChange={(e) => setQ({ ...q, name: e.target.value })} placeholder="AI ga može prepoznati sam" />
        </Field>
      </div>
      <button type="button" onClick={() => setOpen(!open)} className="mt-3 text-[13px] text-lime hover:underline">
        {open ? "− Sakrij" : "+ Dodaj"} Instagram bio i opise objava za analizu feeda (preporučeno)
      </button>
      {open && (
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <Field
            label="Instagram: bio + opisi zadnjih objava"
            hint={
              <>
                Instagram ne dopušta automatski dohvat bez prijave. Otvori{" "}
                {q.instagramHandle ? (
                  <a className="text-lime hover:underline" href={`https://www.instagram.com/${q.instagramHandle.replace(/^@/, "")}/`} target="_blank" rel="noreferrer">
                    profil <ExternalLink className="inline size-3" />
                  </a>
                ) : (
                  "profil"
                )}
                , kopiraj bio i opise 5–10 objava (s poveznicama) i zalijepi ovdje.
              </>
            }
          >
            <Textarea className="min-h-[140px]" value={q.instagramNotes} onChange={(e) => setQ({ ...q, instagramNotes: e.target.value })} placeholder={"BIO: …\n\nObjava 1 (https://instagram.com/p/…): opis…\nObjava 2: …"} />
          </Field>
          <Field label="Dodatne napomene (opcionalno)" hint="Ciljevi, proizvodi koje želiš promovirati, uzori, inspiracija.">
            <Textarea className="min-h-[140px]" value={q.extraNotes} onChange={(e) => setQ({ ...q, extraNotes: e.target.value })} placeholder="npr. Fokus na proteine i kreatin, publika 20–35, želimo više spremanja objava." />
          </Field>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" variant="primary" loading={busy} icon={<Sparkles className="size-4" />} onClick={run} disabled={!q.website && !q.instagramHandle && !q.name && !q.instagramNotes}>
          {busy ? "AI istražuje… (10–60 s)" : res ? "Istraži ponovno" : "Istraži i popuni s AI"}
        </Button>
        {res && (
          <span className="text-[12px] text-subtle">
            {res.run.mode === "live" ? "AI" : "MOCK"} · {res.run.provider} · {res.run.model} · {(res.run.ms / 1000).toFixed(1)} s · {res.run.template}
          </span>
        )}
      </div>

      {busy && <AutofillProgress startedAt={startedAt} expectedMs={expectedMs} hasWebsite={Boolean(q.website)} />}

      {res && !busy && (
        <div className="mt-5 space-y-4 border-t border-line pt-5">
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Opis brenda</div>
              <p className="text-sm leading-relaxed">{res.analysis.description}</p>
              {res.analysis.contentPillars.length > 0 && (
                <>
                  <div className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Predloženi stupovi sadržaja</div>
                  <div className="flex flex-wrap gap-1.5">
                    {res.analysis.contentPillars.map((p) => (
                      <Badge key={p} tone="lime">{p}</Badge>
                    ))}
                  </div>
                </>
              )}
              {(res.analysis.instagram.summary || res.analysis.instagram.visualStyle) && (
                <>
                  <div className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Instagram analiza</div>
                  <p className="text-sm leading-relaxed text-muted">{[res.analysis.instagram.summary, res.analysis.instagram.tone, res.analysis.instagram.visualStyle].filter(Boolean).join(" ")}</p>
                </>
              )}
            </div>
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Predložena paleta</div>
              <div className="flex gap-2">
                {(["background", "surface", "accent", "text", "muted"] as const).map((k) => (
                  <div key={k} className="text-center">
                    <div className="size-10 rounded-lg border border-line-strong" style={{ background: res.suggestion.palette[k] }} />
                    <div className="mt-1 text-[10px] text-subtle">{res.suggestion.palette[k]}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{res.analysis.paletteReasoning}</p>
              <div className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Pročitani izvori</div>
              <ul className="space-y-1 text-[12.5px]">
                {res.sources.length === 0 && <li className="text-subtle">Web-stranica nije navedena.</li>}
                {res.sources.map((s) => (
                  <li key={s.url} className="flex items-start gap-1.5">
                    {s.ok ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-pass" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-fail" />}
                    <a href={s.url} target="_blank" rel="noreferrer" className="break-all text-muted hover:text-lime">
                      {s.title || s.url}
                    </a>
                    {!s.ok && <span className="text-fail">({s.error})</span>}
                  </li>
                ))}
              </ul>
              {res.siteWarnings && res.siteWarnings.length > 0 && (
                <div className="mt-3 rounded-lg border border-review/30 bg-review/10 p-2.5 text-[12px] leading-snug text-review">
                  <b>Primijećeno na web-stranici:</b>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">{res.siteWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
                </div>
              )}
            </div>
          </div>
          {res.analysis.facts.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Činjenice i pretpostavke</div>
              <ul className="space-y-1.5 text-[13px]">
                {res.analysis.facts.map((f, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Badge tone={KIND[f.kind][1]} className="mt-0.5 shrink-0">{KIND[f.kind][0]}</Badge>
                    <span>
                      {f.text}
                      {f.source && /^https?:/.test(f.source) && (
                        <a href={f.source} target="_blank" rel="noreferrer" className="ml-1 text-subtle hover:text-lime">
                          <ExternalLink className="inline size-3" />
                        </a>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {res.analysis.recommendations.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Preporuke</div>
              <ul className="list-disc space-y-1 pl-5 text-[13px] text-muted">
                {res.analysis.recommendations.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          {res.analysis.limitations.length > 0 && <Notice tone="warn">Ograničenja: {res.analysis.limitations.join(" · ")}</Notice>}
          <Notice tone="success">Polja ispod su popunjena. Pregledaj ih, po potrebi uredi i klikni „Spremi”. Paleta i analiza spremaju se uz brend.</Notice>
        </div>
      )}
    </Card>
  );
}

export function BrandForm({ initial, onSubmit, submitLabel = "Spremi brend", showAutofill = true }: { initial: BrandFormValue; onSubmit: (v: BrandFormValue) => Promise<void>; submitLabel?: string; showAutofill?: boolean }) {
  const [v, setV] = useState(initial);
  const [lists, setLists] = useState({
    competitors: initial.competitors.join("\n"),
    visualReferences: initial.visualReferences.join("\n"),
    avoidWords: initial.avoidWords.join(", "),
    brandHashtags: initial.brandHashtags.join(" "),
  });
  const [extras, setExtras] = useState<{ palette?: Palette; intelligence?: unknown }>({});
  const [saving, setSaving] = useState(false);
  const set = (k: keyof BrandFormValue) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  const apply = (r: AutofillResponse) => {
    const s = r.suggestion;
    setV((cur) => ({
      ...cur,
      name: s.name || cur.name,
      instagramHandle: s.instagramHandle || cur.instagramHandle,
      website: s.website || cur.website,
      market: s.market || cur.market,
      targetAudience: s.targetAudience || cur.targetAudience,
      productsText: s.productsText || cur.productsText,
      campaignGoal: s.campaignGoal || cur.campaignGoal,
      toneOfVoice: s.toneOfVoice || cur.toneOfVoice,
    }));
    setLists((cur) => ({
      competitors: s.competitors.length ? s.competitors.join("\n") : cur.competitors,
      visualReferences: cur.visualReferences,
      avoidWords: s.avoidWords.length ? s.avoidWords.join(", ") : cur.avoidWords,
      brandHashtags: s.brandHashtags.length ? s.brandHashtags.join(" ") : cur.brandHashtags,
    }));
    setExtras({ palette: s.palette, intelligence: s.intelligence });
  };

  return (
    <>
      {showAutofill && <AutofillPanel initial={initial} onApply={apply} />}
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            const { palette: _p, intelligence: _i, ...base } = v;
            const website = base.website.trim() && !/^https?:\/\//i.test(base.website.trim()) ? `https://${base.website.trim()}` : base.website.trim();
            await onSubmit({
              ...base,
              website,
              ...extras,
              competitors: lines(lists.competitors),
              visualReferences: lines(lists.visualReferences),
              avoidWords: lines(lists.avoidWords),
              brandHashtags: lists.brandHashtags.split(/\s+/).filter(Boolean).map((t) => (t.startsWith("#") ? t : `#${t}`)),
            });
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Naziv brenda *">
            <Input required value={v.name} onChange={set("name")} placeholder="npr. GymBeam Hrvatska" />
          </Field>
          <Field label="Instagram profil">
            <Input value={v.instagramHandle} onChange={set("instagramHandle")} placeholder="@brend" />
          </Field>
          <Field label="Web-stranica">
            <Input value={v.website} onChange={set("website")} placeholder="https://..." />
          </Field>
          <Field label="Tržište">
            <Input value={v.market} onChange={set("market")} />
          </Field>
        </div>
        <Field label="Ciljana publika">
          <Textarea value={v.targetAudience} onChange={set("targetAudience")} placeholder="Tko su, što ih motivira, gdje su u funnelu" />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Proizvodi (opis)" hint="Konkretne proizvode s URL-om službene stranice dodaješ nakon spremanja.">
            <Textarea value={v.productsText} onChange={set("productsText")} />
          </Field>
          <Field label="Kampanjski cilj">
            <Textarea value={v.campaignGoal} onChange={set("campaignGoal")} />
          </Field>
          <Field label="Ton komunikacije">
            <Textarea value={v.toneOfVoice} onChange={set("toneOfVoice")} />
          </Field>
          <Field label="Konkurenti" hint="Jedan po retku; URL-ovi se dohvaćaju kao izvori.">
            <Textarea value={lists.competitors} onChange={(e) => setLists({ ...lists, competitors: e.target.value })} />
          </Field>
          <Field label="Vizualne reference (URL-ovi)" hint="Jedan po retku, npr. poveznice na Instagram objave koje su uzor.">
            <Textarea value={lists.visualReferences} onChange={(e) => setLists({ ...lists, visualReferences: e.target.value })} />
          </Field>
          <div className="space-y-4">
            <Field label="Brand hashtagovi">
              <Input value={lists.brandHashtags} onChange={(e) => setLists({ ...lists, brandHashtags: e.target.value })} placeholder="#Brend #BrendHR" />
            </Field>
            <Field label="Izrazi koje brend ne koristi" hint="Odvojeno zarezom — QA ih blokira.">
              <Input value={lists.avoidWords} onChange={(e) => setLists({ ...lists, avoidWords: e.target.value })} placeholder="garantirano, čudo" />
            </Field>
          </div>
        </div>
        {extras.palette && (
          <div className="flex items-center gap-3 rounded-lg border border-line bg-raised px-4 py-3 text-[13px]">
            <span className="text-muted">AI paleta će se spremiti uz brend:</span>
            {(["background", "surface", "accent", "text", "muted"] as const).map((k) => (
              <span key={k} title={`${k} ${extras.palette![k]}`} className="size-5 rounded border border-line-strong" style={{ background: extras.palette![k] }} />
            ))}
            <button type="button" className="ml-auto text-subtle hover:text-fg" onClick={() => setExtras({ intelligence: extras.intelligence })}>
              Zadrži postojeću paletu
            </button>
          </div>
        )}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={saving}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </>
  );
}
