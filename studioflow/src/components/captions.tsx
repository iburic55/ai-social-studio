"use client";
import { useState } from "react";
import { AlertTriangle, Copy, RefreshCw, Sparkles } from "lucide-react";
import type { CaptionSet, Content, Lang, SystemInfo } from "@/lib/types";
import { api, copyText } from "@/lib/client";
import { Badge, Button, Segmented, textareaCls, useToast } from "./ui";

const LIMIT = 2200;

export function CaptionsPanel({ content, sys, onChange, onContent }: { content: Content; sys: SystemInfo | null; onChange: (lang: Lang, c: CaptionSet) => void; onContent: (c: Content) => void }) {
  const [lang, setLang] = useState<Lang>("hr");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const cap = content.captions[lang];

  const generate = async (mode: "auto" | "demo" = "auto") => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ content: Content; caption: CaptionSet }>(`/api/contents/${content.id}/captions`, { method: "POST", json: { lang, mode } });
      onContent(r.content);
      toast(r.caption.source === "openai" ? "Opis je generiran (OpenAI)." : "Demo opis je pripremljen.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async (text: string, what: string) => {
    if (await copyText(text)) toast(`${what} kopirano.`);
  };
  const set = (patch: Partial<CaptionSet>) => cap && onChange(lang, { ...cap, ...patch });
  const full = cap ? `${cap.title}\n\n${cap.body}\n\n${cap.cta}\n.\n.\n${cap.hashtags.join(" ")}` : "";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <Segmented
          value={lang}
          onChange={(l) => (setLang(l), setErr(null))}
          options={[
            { id: "hr", label: "Hrvatski" },
            { id: "en", label: "English" },
          ]}
        />
        <Button variant={cap ? "secondary" : "gold"} size="sm" loading={busy} icon={cap ? <RefreshCw className="size-4" /> : <Sparkles className="size-4" />} onClick={() => generate()}>
          {cap ? "Generiraj ponovno" : "Generiraj opis"}
        </Button>
      </div>

      {sys?.ai === "demo" && (
        <div className="rounded-xl bg-gold-soft text-[#6d5126] text-[12.5px] p-3 leading-relaxed">
          <b>Demo način:</b> OpenAI ključ nije postavljen, pa se koriste pripremljeni predlošci teksta (ne AI). Za prave AI opise dodajte <code className="bg-white/60 px-1 rounded">OPENAI_API_KEY</code> u <code className="bg-white/60 px-1 rounded">.env.local</code> i ponovno pokrenite aplikaciju.
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-[#fdf1ee] text-danger text-[13px] p-3 flex gap-2 items-start">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            {err}
            <button className="block mt-1 underline font-medium" onClick={() => generate("demo")}>
              Koristi demo tekst
            </button>
          </div>
        </div>
      )}

      {!cap ? (
        <p className="text-sm text-muted">Kliknite „Generiraj opis” — pripremit ću naslov, Instagram opis, hashtagove, poziv na rezervaciju i tekst za Story.</p>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <Badge tone={cap.source === "openai" ? "success" : "warn"}>{cap.source === "openai" ? "Generirao OpenAI" : "Demo predložak"}</Badge>
            <span className="text-xs text-muted">Sve možete urediti.</span>
          </div>
          <CapField label="Naslov" value={cap.title} onCopy={() => copy(cap.title, "Naslov")}>
            <input className={textareaCls + " !py-2"} value={cap.title} onChange={(e) => set({ title: e.target.value })} />
          </CapField>
          <CapField label={`Instagram opis · ${full.length}/${LIMIT}`} value={cap.body} onCopy={() => copy(cap.body, "Opis")} warn={full.length > LIMIT}>
            <textarea className={textareaCls} rows={7} value={cap.body} onChange={(e) => set({ body: e.target.value })} />
          </CapField>
          <CapField label={`Hashtagovi · ${cap.hashtags.length}/30`} value={cap.hashtags.join(" ")} onCopy={() => copy(cap.hashtags.join(" "), "Hashtagovi")}>
            <textarea
              className={textareaCls}
              rows={3}
              value={cap.hashtags.join(" ")}
              onChange={(e) =>
                set({
                  hashtags: e.target.value
                    .split(/\s+/)
                    .filter(Boolean)
                    .map((t) => (t.startsWith("#") ? t : "#" + t))
                    .slice(0, 30),
                })
              }
            />
          </CapField>
          <CapField label="Poziv na rezervaciju" value={cap.cta} onCopy={() => copy(cap.cta, "Poziv")}>
            <textarea className={textareaCls} rows={2} value={cap.cta} onChange={(e) => set({ cta: e.target.value })} />
          </CapField>
          <CapField label="Tekst za Story" value={cap.story} onCopy={() => copy(cap.story, "Story tekst")}>
            <input className={textareaCls + " !py-2"} value={cap.story} onChange={(e) => set({ story: e.target.value })} />
          </CapField>
          <Button className="w-full" icon={<Copy className="size-4" />} onClick={() => copy(full, "Cijeli opis za Instagram")}>
            Kopiraj sve za Instagram
          </Button>
        </>
      )}
    </div>
  );
}

function CapField({ label, children, onCopy, warn }: { label: string; value: string; children: React.ReactNode; onCopy: () => void; warn?: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className={"text-[12.5px] font-medium " + (warn ? "text-danger" : "text-ink-3")}>{label}</span>
        <button onClick={onCopy} className="text-xs text-muted hover:text-ink inline-flex items-center gap-1">
          <Copy className="size-3.5" /> Kopiraj
        </button>
      </div>
      {children}
    </div>
  );
}
