"use client";
import { useState } from "react";
import { Check, Copy, Hash, Languages, Shuffle, Sparkles } from "lucide-react";
import { Badge, Button, Select, api, cx, useToast } from "../ui";

type Variant = { angle: string; hook: string; caption: string };
type Group = { key: string; label: string; tags: string[] };
type Meta = { provider: string; mode: string; ms: number };

const LANGS: [string, string][] = [
  ["en", "Engleski"],
  ["de", "Njemački"],
  ["sl", "Slovenski"],
  ["it", "Talijanski"],
  ["sr", "Srpski (latinica)"],
];
const TABS = [
  { key: "variants", label: "A/B varijante", icon: Shuffle },
  { key: "translate", label: "Prijevod", icon: Languages },
  { key: "hashtags", label: "Hashtagovi", icon: Hash },
] as const;
const GROUP_TONE: Record<string, string> = { branded: "border-lime/40 bg-lime/10 text-lime", niche: "border-info/40 bg-info/10 text-info", broad: "border-violet/40 bg-violet/10 text-violet", local: "border-pink/40 bg-pink/10 text-pink" };

const metaLine = (m: Meta | null) => (m ? `${m.provider}${m.mode === "mock" ? " · MOCK" : ""} · ${(m.ms / 1000).toFixed(1)} s` : "");

/** A/B variants, translation and hashtag research for one post. Suggestions only — the user applies and saves. */
export function CaptionTools({ conceptId, text, tags, onApplyText, onApplyTags }: { conceptId: string; text: string; tags: string; onApplyText: (t: string) => void; onApplyTags: (t: string) => void }) {
  const toast = useToast();
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("variants");
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [lang, setLang] = useState("en");
  const [translation, setTranslation] = useState<{ text: string; note: string; lang: string } | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);

  const call = async <T,>(body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await api<T & Meta>("/api/ai/caption-tools", { method: "POST", json: { conceptId, ...body } });
      setMeta(r);
      return r;
    } catch (e) {
      toast((e as Error).message, "err");
      return null;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-line bg-raised/30">
      <div className="flex flex-wrap items-center gap-1 border-b border-line p-1.5">
        <span className="flex items-center gap-1.5 px-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-lime"><Sparkles className="size-3.5" /> AI alati</span>
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)} className={cx("focus-ring flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] transition", tab === t.key ? "bg-panel font-medium text-fg shadow-sm ring-1 ring-line-strong" : "text-muted hover:text-fg")}>
            <t.icon className="size-3.5" /> {t.label}
          </button>
        ))}
        {meta && <span className="ml-auto pr-2 text-[11px] text-subtle">{metaLine(meta)}</span>}
      </div>

      <div className="p-3.5">
        {tab === "variants" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] text-muted">3 različita pristupa istoj poruci. Usporedi ih, odaberi jednu i spremi kao novu verziju.</p>
              <Button size="sm" variant="primary" loading={busy} icon={<Shuffle className="size-3.5" />} onClick={async () => { const r = await call<{ variants: Variant[] }>({ tool: "variants", text }); if (r) setVariants(r.variants); }}>
                {variants.length ? "Nove varijante" : "Generiraj 3 varijante"}
              </Button>
            </div>
            {variants.length > 0 && (
              <div className="grid gap-2.5 xl:grid-cols-3">
                {variants.map((v, i) => (
                  <div key={i} className="flex flex-col rounded-xl border border-line bg-panel p-3">
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <span className="grid size-6 place-items-center rounded-md bg-lime/15 text-[11px] font-bold text-lime">{String.fromCharCode(65 + i)}</span>
                      <Badge tone="info">{v.angle}</Badge>
                      <span className="ml-auto text-[11px] text-subtle">{v.caption.length} zn.</span>
                    </div>
                    <div className="text-[13px] font-semibold leading-snug">{v.hook}</div>
                    <p className="mt-1 line-clamp-6 flex-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-muted">{v.caption}</p>
                    <Button size="sm" className="mt-2.5" icon={<Check className="size-3.5" />} onClick={() => { onApplyText(v.caption); toast(`Varijanta ${String.fromCharCode(65 + i)} je u editoru — Spremi verziju (Ctrl+S) kad si zadovoljan.`); }}>
                      Koristi varijantu {String.fromCharCode(65 + i)}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "translate" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select className="h-8 w-48 text-[12.5px]" value={lang} onChange={(e) => setLang(e.target.value)}>
                {LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
              <Button size="sm" variant="primary" loading={busy} disabled={!text.trim()} icon={<Languages className="size-3.5" />} onClick={async () => { const r = await call<{ text: string; note: string; lang: string }>({ tool: "translate", text, lang }); if (r) setTranslation(r); }}>
                Prevedi caption
              </Button>
              <span className="text-[12px] text-subtle">Lokalizacija uz ton brenda. Nazivi proizvoda se ne prevode.</span>
            </div>
            {translation && (
              <div className="rounded-xl border border-line bg-panel p-3">
                <div className="mb-1.5 flex items-center gap-2 text-[12px] text-muted">
                  <Badge tone="lime">{LANGS.find(([k]) => k === translation.lang)?.[1]}</Badge>
                  {translation.note}
                </div>
                <p className="max-h-56 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed">{translation.text}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button size="sm" icon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} onClick={async () => { await navigator.clipboard.writeText(translation.text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
                    {copied ? "Kopirano" : "Kopiraj prijevod"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { if (confirm("Zamijeniti hrvatski caption prijevodom u editoru? (Stara verzija ostaje u povijesti nakon spremanja.)")) onApplyText(translation.text); }}>
                    Zamijeni caption u editoru
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "hashtags" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] text-muted">Set po veličini: brendirani, nišni, široki i lokalni. Veličine su procjena AI-ja, ne stvarni podaci s Instagrama.</p>
              <Button size="sm" variant="primary" loading={busy} icon={<Hash className="size-3.5" />} onClick={async () => { const r = await call<{ groups: Group[]; note: string }>({ tool: "hashtags", text }); if (r) { setGroups(r.groups); setNote(r.note); setPicked(new Set(r.groups.flatMap((g) => g.tags))); } }}>
                {groups.length ? "Istraži ponovno" : "Istraži hashtagove"}
              </Button>
            </div>
            {groups.length > 0 && (
              <>
                {groups.filter((g) => g.tags.length).map((g) => (
                  <div key={g.key}>
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">{g.label}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {g.tags.map((t) => {
                        const on = picked.has(t);
                        return (
                          <button key={t} type="button" onClick={() => setPicked((p) => { const n = new Set(p); if (on) n.delete(t); else n.add(t); return n; })} className={cx("rounded-full border px-2.5 py-1 text-[12px] transition", on ? GROUP_TONE[g.key] : "border-line-strong text-subtle line-through")}>
                            {t}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {note && <p className="text-[12px] text-subtle">💡 {note}</p>}
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <span className={cx("text-[12px]", picked.size > 15 ? "text-review" : "text-muted")}>{picked.size} odabrano · preporuka 8–15</span>
                  <Button size="sm" variant="primary" disabled={!picked.size} onClick={() => { onApplyTags([...picked].join(" ")); toast("Hashtagovi zamijenjeni u editoru — spremi verziju."); }}>Zamijeni hashtagove</Button>
                  <Button size="sm" disabled={!picked.size} onClick={() => { const cur = tags.split(/\s+/).filter(Boolean); const merged = [...new Set([...cur, ...picked])]; onApplyTags(merged.join(" ")); toast("Dodano postojećim hashtagovima."); }}>Dodaj postojećima</Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
