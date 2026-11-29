"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUp, Bot, CheckCircle2, Loader2, Play, ShieldCheck, Sparkles, X } from "lucide-react";
import { api, cx } from "./ui";

type Act = { type: string; confirm: boolean; [k: string]: unknown };
type Msg = { role: "user" | "assistant"; content: string; actions?: Act[]; meta?: string; done?: Record<number, string> };

const LABEL: Record<string, (a: Act) => string> = {
  navigate: (a) => `Otvori ${a.label || a.path}`,
  create_brand_from_web: (a) => `Izradi brend iz ${a.website}${a.instagramHandle ? ` (${a.instagramHandle})` : ""}`,
  add_product: (a) => `Dodaj proizvod „${a.name}”`,
  create_campaign: (a) => `Izradi kampanju „${a.name}”`,
  run_stage: (a) => `Pokreni fazu ${a.stage}${a.instruction ? ` · „${a.instruction}”` : ""}`,
  autopilot: () => "Pokreni autopilot (sve preostale faze)",
  rewrite_caption: (a) => `Prepravi caption · „${a.instruction}”`,
};

const SUGGESTIONS = ["Izradi brend iz gymbeam.hr i @gymbeamhr", "Skrati caption objave 1 i dodaj pitanje publici", "Pokreni autopilot za ovu kampanju", "Kako dodati besplatni API ključ?"];

export function Assistant() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "assistant", content: "Bok! Napiši što želiš napraviti — npr. „izradi brend iz gymbeam.hr” ili „skrati caption objave 2”. Svaku radnju koja mijenja podatke prvo potvrđuješ." }]);
  const end = useRef<HTMLDivElement>(null);
  const campaignId = /^\/campaigns\/([0-9a-f-]{36})/.exec(path ?? "")?.[1];

  useEffect(() => {
    // block body: newer Chrome returns a Promise from scrollIntoView, which React would treat as a cleanup
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy, open]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const show = () => setOpen(true);
    window.addEventListener("keydown", h);
    window.addEventListener("assistant:open", show);
    return () => {
      window.removeEventListener("keydown", h);
      window.removeEventListener("assistant:open", show);
    };
  }, []);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: text.trim() }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      const r = await api<{ reply: string; actions: Act[]; provider: string; model: string }>("/api/assistant", {
        method: "POST",
        json: { messages: next.filter((m, i) => i > 0).map(({ role, content }) => ({ role, content })), campaignId, path },
      });
      // navigation changes nothing → do it right away; data-changing actions still wait for "Izvrši"
      const nav = r.actions.length === 1 && r.actions[0].type === "navigate" ? r.actions[0] : null;
      setMsgs((m) => [...m, { role: "assistant", content: r.reply, actions: r.actions, meta: `${r.provider} · ${r.model}`, done: nav ? { 0: "Otvoreno" } : {} }]);
      if (nav) router.push(String(nav.path));
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", content: `Greška: ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (mi: number, ai: number, a: Act) => {
    const key = `${mi}:${ai}`;
    setRunning(key);
    try {
      if (a.type === "navigate") {
        router.push(String(a.path));
        setMsgs((m) => m.map((x, i) => (i === mi ? { ...x, done: { ...x.done, [ai]: "Otvoreno" } } : x)));
        return;
      }
      const { confirm: _c, ...action } = a;
      const r = await api<{ message: string; navigate?: string }>("/api/assistant/execute", { method: "POST", json: { action } });
      setMsgs((m) => [...m.map((x, i) => (i === mi ? { ...x, done: { ...x.done, [ai]: "Izvršeno" } } : x)), { role: "assistant", content: `✓ ${r.message}` }]);
      if (r.navigate) {
        router.push(r.navigate);
        router.refresh();
      }
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", content: `Radnja nije uspjela: ${(e as Error).message}` }]);
    } finally {
      setRunning(null);
    }
  };

  return (
    <>
      {!open && (
        <button onClick={() => setOpen(true)} className="fixed bottom-24 right-4 z-40 flex items-center gap-2 rounded-full lg:bottom-5 lg:right-5 bg-lime p-3.5 sm:px-4 sm:py-3 text-sm font-semibold text-on-accent shadow-[0_8px_30px_color-mix(in_srgb,var(--color-lime)_30%,transparent)] transition hover:scale-[1.03]" title="AI asistent (Ctrl+J)" aria-label="AI asistent">
          <Bot className="size-5" /> <span className="hidden sm:inline">AI asistent</span>
        </button>
      )}
      {open && (
        <div className="fixed inset-x-2 bottom-2 z-50 flex h-[min(640px,calc(100dvh-16px))] flex-col overflow-hidden rounded-2xl border border-line-strong bg-panel shadow-2xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[min(420px,calc(100vw-40px))] sm:h-[min(640px,calc(100vh-40px))]">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <span className="grid size-8 place-items-center rounded-lg bg-lime text-on-accent"><Sparkles className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <div className="font-display text-[15px] font-semibold">AI asistent</div>
              <div className="flex items-center gap-1 text-[11px] text-subtle"><ShieldCheck className="size-3" /> radnje izvršava tek nakon tvoje potvrde · Ctrl+J</div>
            </div>
            <button onClick={() => setOpen(false)} className="text-subtle hover:text-fg" aria-label="Zatvori"><X className="size-5" /></button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {msgs.map((m, mi) => (
              <div key={mi} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div className={cx("max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed", m.role === "user" ? "bg-lime text-on-accent" : "bg-raised")}>
                  <div className="whitespace-pre-wrap">{m.content}</div>
                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-2.5 space-y-1.5">
                      {m.actions.map((a, ai) => {
                        const done = m.done?.[ai];
                        const isRunning = running === `${mi}:${ai}`;
                        return (
                          <button
                            key={ai}
                            disabled={Boolean(done) || Boolean(running)}
                            onClick={() => runAction(mi, ai, a)}
                            className={cx("flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[12.5px] transition", done ? "border-pass/30 bg-pass/10 text-pass" : "border-lime/40 bg-ink hover:bg-lime/10")}
                          >
                            {done ? <CheckCircle2 className="size-4 shrink-0" /> : isRunning ? <Loader2 className="size-4 shrink-0 animate-spin text-lime" /> : <Play className="size-4 shrink-0 text-lime" />}
                            <span className="flex-1">{(LABEL[a.type] ?? (() => a.type))(a)}</span>
                            {!done && <span className="text-[11px] text-subtle">{a.confirm ? "Izvrši" : "Otvori"}</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {m.meta && <div className="mt-1.5 text-[10.5px] text-subtle">{m.meta}</div>}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex items-center gap-2 text-[12.5px] text-muted"><Loader2 className="size-4 animate-spin text-lime" /> Razmišljam…</div>
            )}
            {msgs.length === 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-full border border-line-strong px-3 py-1 text-[12px] text-muted hover:border-lime/50 hover:text-lime">{s}</button>
                ))}
              </div>
            )}
            <div ref={end} />
          </div>
          <form
            className="flex items-end gap-2 border-t border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              rows={1}
              placeholder={campaignId ? "Npr. „regeneriraj pozadinu objave 2”" : "Što želiš napraviti?"}
              className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-line-strong bg-ink px-3 py-2.5 text-[13.5px] outline-none focus:border-lime/50"
            />
            <button type="submit" disabled={!input.trim() || busy} className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime text-on-accent disabled:opacity-40" aria-label="Pošalji">
              <ArrowUp className="size-5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
