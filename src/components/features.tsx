"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Bot, CalendarDays, CheckCircle2, Compass, FlaskConical, Gauge, Lightbulb, Package, Palette, Search, SearchCheck, ShieldCheck, Shuffle, Smartphone, Store, Wand2, type LucideIcon } from "lucide-react";
import { CORE, EXTRAS, type FeatureKey, type Features } from "@/lib/features";
import { api, cx, useToast } from "./ui";

const ICONS: Record<string, LucideIcon> = { store: Store, "search-check": SearchCheck, lightbulb: Lightbulb, palette: Palette, "shield-check": ShieldCheck, package: Package, gauge: Gauge, shuffle: Shuffle, wand: Wand2, calendar: CalendarDays, bot: Bot, search: Search, compass: Compass, flask: FlaskConical, smartphone: Smartphone };

type Ctx = { features: Features; set: (k: FeatureKey, v: boolean) => Promise<void> };
const FeaturesCtx = createContext<Ctx | null>(null);

export function FeaturesProvider({ initial, children }: { initial: Features; children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const [features, setFeatures] = useState(initial);
  const set = async (k: FeatureKey, v: boolean) => {
    const prev = features;
    setFeatures({ ...features, [k]: v });
    try {
      setFeatures(await api<Features>("/api/features", { method: "PATCH", json: { [k]: v } }));
      router.refresh(); // server-rendered parts (navigation, pages) follow the switch
    } catch (e) {
      setFeatures(prev);
      toast((e as Error).message, "err");
    }
  };
  return <FeaturesCtx.Provider value={{ features, set }}>{children}</FeaturesCtx.Provider>;
}

export function useFeatures() {
  const c = useContext(FeaturesCtx);
  if (!c) throw new Error("FeaturesProvider missing");
  return c;
}
/** Client gate: renders children only when the feature is on. */
export const useFeature = (k: FeatureKey) => useFeatures().features[k];
export function IfFeature({ k, children }: { k: FeatureKey; children: ReactNode }) {
  return useFeature(k) ? <>{children}</> : null;
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cx("focus-ring relative h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-lime" : "bg-line-strong")}
    >
      <span className={cx("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

/** "Funkcije" panel: core (part of the assignment, always on) + extras with switches. */
export function FeatureToggles({ compact = false }: { compact?: boolean }) {
  const { features, set } = useFeatures();
  const onCount = EXTRAS.filter((f) => features[f.key]).length;
  return (
    <div className={cx("grid gap-4", !compact && "lg:grid-cols-[1fr_1.25fr]")}>
      <section className="rounded-2xl border border-line bg-panel p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-display text-[16px] font-semibold">Dio zadatka</h3>
          <span className="rounded-full bg-pass/12 px-2 py-0.5 text-[11.5px] font-semibold text-pass">uvijek uključeno</span>
        </div>
        <ul className="space-y-1.5">
          {CORE.map((c) => {
            const I = ICONS[c.icon];
            return (
              <li key={c.label} className="flex items-start gap-2.5 rounded-xl px-2 py-1.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-pass/10 text-pass"><I className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[13.5px] font-medium">{c.label} <CheckCircle2 className="size-3.5 text-pass" /></span>
                  <span className="block text-[12px] leading-snug text-muted">{c.desc}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="rounded-2xl border border-line bg-panel p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-display text-[16px] font-semibold">Dodatne funkcije</h3>
          <span className="text-[12px] text-subtle">{onCount}/{EXTRAS.length} uključeno</span>
        </div>
        <ul className="divide-y divide-line">
          {EXTRAS.map((f) => {
            const I = ICONS[f.icon];
            const on = features[f.key];
            return (
              <li key={f.key} className="flex items-center gap-3 py-2.5">
                <span className={cx("grid size-9 shrink-0 place-items-center rounded-xl transition", on ? "bg-lime/15 text-lime" : "bg-raised text-subtle")}><I className="size-[18px]" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium">{f.label}</span>
                  <span className="block text-[12px] leading-snug text-muted">{f.desc}</span>
                </span>
                <Switch on={on} onChange={(v) => set(f.key, v)} label={f.label} />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
