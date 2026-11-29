"use client";
import { useFeature } from "../features";
import { useState } from "react";
import { Check, Loader2, Sparkles, Wand2, X } from "lucide-react";
import { api, cx, useToast } from "@/components/ui";

const PRESETS: [string, string][] = [
  ["shorter", "Kraće"],
  ["energetic", "Energičnije"],
  ["emotional", "Toplije"],
  ["hook", "Jači hook"],
  ["formal", "Profesionalnije"],
  ["fix", "Ispravi pravopis"],
];

/** Small AI writing assistant attached to a text field: suggestion first, user applies it. */
export function AiAssist({ campaignId, field, text, onApply, compact = false }: { campaignId: string; field: "caption" | "headline" | "body" | "kicker" | "cta" | "alt"; text: string; onApply: (t: string) => void; compact?: boolean }) {
  const enabled = useFeature("aiAssist");
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [s, setS] = useState<{ text: string; note: string; provider: string; ms: number } | null>(null);
  const ask = async (preset?: string) => {
    if (!text.trim()) return toast("Polje je prazno.", "err");
    setBusy(preset ?? "custom");
    setS(null);
    try {
      const r = await api<{ text: string; note: string; provider: string; ms: number }>("/api/ai/rewrite", { method: "POST", json: { campaignId, field, text, preset, instruction: preset ? undefined : custom } });
      setS(r);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };
  if (!enabled) return null;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={cx("inline-flex items-center gap-1 rounded-md border border-lime/30 bg-lime/10 px-2 py-0.5 text-[11.5px] font-medium text-lime hover:bg-lime/20", compact && "px-1.5")}>
        <Wand2 className="size-3" /> AI
      </button>
    );
  return (
    <div className="mt-1.5 rounded-lg border border-lime/30 bg-lime/[0.04] p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Sparkles className="size-3.5 text-lime" />
        {PRESETS.map(([k, l]) => (
          <button key={k} type="button" disabled={Boolean(busy)} onClick={() => ask(k)} className="inline-flex items-center gap-1 rounded-md border border-line-strong bg-raised px-2 py-1 text-[12px] hover:border-lime/50 hover:text-lime disabled:opacity-50">
            {busy === k && <Loader2 className="size-3 animate-spin" />} {l}
          </button>
        ))}
        <button type="button" onClick={() => { setOpen(false); setS(null); }} className="ml-auto text-subtle hover:text-fg" aria-label="Zatvori">
          <X className="size-4" />
        </button>
      </div>
      <div className="mt-2 flex gap-1.5">
        <input value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => e.key === "Enter" && custom.trim() && (e.preventDefault(), ask())} placeholder="Vlastita uputa, npr. „spomeni trening nogu”" className="h-8 flex-1 rounded-md border border-line-strong bg-ink px-2.5 text-[12.5px] outline-none focus:border-lime/50" />
        <button type="button" disabled={!custom.trim() || Boolean(busy)} onClick={() => ask()} className="inline-flex h-8 items-center gap-1 rounded-md bg-lime px-2.5 text-[12px] font-medium text-on-accent disabled:opacity-40">
          {busy === "custom" ? <Loader2 className="size-3 animate-spin" /> : <Wand2 className="size-3" />} Primijeni
        </button>
      </div>
      {busy && <div className="mt-2 text-[11.5px] text-muted">AI piše prijedlog…</div>}
      {s && (
        <div className="mt-2 rounded-md border border-line bg-panel p-2.5">
          <div className="whitespace-pre-wrap text-[13px] leading-relaxed">{s.text}</div>
          <div className="mt-1.5 text-[11px] text-subtle">{s.note} · {s.provider} · {(s.ms / 1000).toFixed(1)} s</div>
          <div className="mt-2 flex gap-1.5">
            <button type="button" onClick={() => { onApply(s.text); setS(null); toast("Prijedlog primijenjen — pregled se osvježava uživo, spremi verziju kad si zadovoljan."); }} className="inline-flex h-7 items-center gap-1 rounded-md bg-lime px-2.5 text-[12px] font-medium text-on-accent">
              <Check className="size-3.5" /> Prihvati
            </button>
            <button type="button" onClick={() => setS(null)} className="inline-flex h-7 items-center gap-1 rounded-md border border-line-strong px-2.5 text-[12px] text-muted hover:text-fg">
              Odbaci
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
