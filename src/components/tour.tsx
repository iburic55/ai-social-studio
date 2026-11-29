"use client";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { Button, cx } from "./ui";

const KEY = "ass.tour.v1";

type Step = { target?: string; title: string; body: string };
const STEPS: Step[] = [
  { title: "Dobrodošao u AI Social Studio 👋", body: "Za par minuta od Instagram brenda dobiješ tri gotove objave: koncept, tekst, vizual i provjeru kvalitete. Ovaj kratki obilazak pokazuje gdje je što (6 koraka, može se preskočiti)." },
  { target: "steps", title: "Put do objava u 4 koraka", body: "Brend → Kampanja → Generiraj → Uredi i izvezi. Zelena kvačica znači da je korak gotov, a istaknuti korak je sljedeći. Klikni ga i nastavi." },
  { target: "new-campaign", title: "Nova kampanja", body: "Odaberi brend, cilj, proizvode i formate (feed, story). Zatim Autopilot sam prolazi sve faze i prikazuje napredak, preostalo vrijeme i trošak AI poziva." },
  { target: "nav", title: "Izbornik", body: "Objave: sve objave na jednom mjestu. Kalendar: raspored i izvoz .ics. Brendovi: profil, paleta i proizvodi. Admin: besplatni limiti i šifrirani API ključevi (zaštićeno lozinkom)." },
  { target: "search", title: "Traži bilo što · Ctrl K", body: "Kampanje, objave (i po tekstu captiona), brendove, stranice i radnje, poput promjene teme ili otvaranja asistenta." },
  { target: "assistant", title: "AI asistent · Ctrl J", body: "Napiši što želiš, npr. „izradi brend iz gymbeam.hr” ili „skrati caption objave 2”. Radnje koje mijenjaju podatke izvršava tek nakon tvoje potvrde." },
  { target: "theme", title: "Svijetla ili tamna tema", body: "Odaberi izgled koji ti odgovara, ili neka prati postavke sustava. Vodič uvijek možeš ponovno pokrenuti tipkom „Vodič” ili kroz Ctrl K." },
];

function visibleRect(sel?: string) {
  if (!sel) return null;
  const el = document.querySelector<HTMLElement>(`[data-tour="${sel}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") return null;
  return r;
}

/** First-run guided tour with a spotlight on real UI elements. Auto-starts once on the home page. */
export function Tour() {
  const path = usePathname();
  const router = useRouter();
  const [i, setI] = useState<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [vw, setVw] = useState(1440);

  const finish = useCallback(() => {
    setI(null);
    try {
      localStorage.setItem(KEY, new Date().toISOString());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const start = () => {
      if (window.location.pathname !== "/") router.push("/");
      setI(0);
    };
    window.addEventListener("tour:start", start);
    return () => window.removeEventListener("tour:start", start);
  }, [router]);

  useEffect(() => {
    if (path !== "/") return;
    let seen = "1";
    try {
      seen = localStorage.getItem(KEY) ?? "";
    } catch {
      /* ignore */
    }
    if (seen) return;
    const h = setTimeout(() => setI(0), 1200);
    return () => clearTimeout(h);
  }, [path]);

  const measure = useCallback(() => {
    if (i == null) return;
    setVw(window.innerWidth);
    setRect(visibleRect(STEPS[i].target));
  }, [i]);

  useLayoutEffect(() => {
    if (i == null) return;
    const el = STEPS[i].target ? document.querySelector<HTMLElement>(`[data-tour="${STEPS[i].target}"]`) : null;
    if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    measure();
    const t = setTimeout(measure, 350);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [i, measure, path]);

  useEffect(() => {
    if (i == null) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setI((x) => (x == null ? x : Math.min(x + 1, STEPS.length - 1)));
      if (e.key === "ArrowLeft") setI((x) => (x == null ? x : Math.max(x - 1, 0)));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [i, finish]);

  if (i == null) return null;
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const pad = 8;
  // tooltip placement: right of the target if there is room, else below / above, else centred
  const W = Math.min(360, vw - 32);
  let style: React.CSSProperties = { left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: W };
  if (rect) {
    const right = rect.right + pad + 16;
    if (right + W < vw - 16) style = { left: right, top: Math.max(16, Math.min(rect.top, window.innerHeight - 260)), width: W };
    else if (rect.bottom + 230 < window.innerHeight) style = { left: Math.max(16, Math.min(rect.left, vw - W - 16)), top: rect.bottom + pad + 12, width: W };
    else style = { left: Math.max(16, Math.min(rect.left, vw - W - 16)), top: Math.max(16, rect.top - pad - 230), width: W };
  }

  return (
    <div className="fixed inset-0 z-[70]" aria-live="polite">
      {/* spotlight: a transparent hole with a huge shadow dims everything else */}
      {rect ? (
        <div className="pointer-events-none absolute rounded-2xl ring-2 ring-lime transition-all duration-300" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: "0 0 0 9999px color-mix(in srgb, var(--color-scrim) 62%, transparent)" }} />
      ) : (
        <div className="absolute inset-0 bg-scrim/60 backdrop-blur-[2px]" />
      )}
      <div className="absolute inset-0" onClick={finish} />
      <div role="dialog" aria-modal="true" aria-label={step.title} className="rise absolute rounded-2xl border border-line-strong bg-panel p-5 shadow-2xl" style={style}>
        <div className="mb-2 flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-lg bg-lime text-on-accent"><Compass className="size-4" /></span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Vodič · {i + 1}/{STEPS.length}</span>
          <button onClick={finish} aria-label="Zatvori vodič" className="ml-auto text-subtle hover:text-fg"><X className="size-4" /></button>
        </div>
        <h3 className="font-display text-[18px] font-semibold leading-tight">{step.title}</h3>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{step.body}</p>
        <div className="mt-4 flex items-center gap-1.5">
          {STEPS.map((_, n) => <span key={n} className={cx("h-1.5 rounded-full transition-all", n === i ? "w-5 bg-lime" : "w-1.5 bg-line-strong")} />)}
          <div className="ml-auto flex gap-2">
            {i > 0 && <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={() => setI(i - 1)}>Natrag</Button>}
            {i === 0 && <Button size="sm" variant="ghost" onClick={finish}>Preskoči</Button>}
            {last ? (
              <Button size="sm" variant="primary" onClick={() => { finish(); router.push("/campaigns/new"); }}>Kreni: nova kampanja</Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => setI(i + 1)}>Dalje <ArrowRight className="size-3.5" /></Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
