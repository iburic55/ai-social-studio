"use client";
import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cx } from "./ui";

export type ThemePref = "dark" | "light" | "system";
import { THEME_KEY as KEY } from "@/lib/theme-init";

function resolve(p: ThemePref): "dark" | "light" {
  if (p !== "system") return p;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function apply(p: ThemePref, animate: boolean) {
  const el = document.documentElement;
  if (animate) {
    el.classList.add("theme-anim");
    window.setTimeout(() => el.classList.remove("theme-anim"), 300);
  }
  el.dataset.theme = resolve(p);
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(() => {
    if (typeof window === "undefined") return "dark";
    try {
      return (localStorage.getItem(KEY) as ThemePref) || "dark";
    } catch {
      return "dark";
    }
  });
  // keep every toggle in sync (sidebar, Ctrl+K palette, mobile header)
  useEffect(() => {
    const h = (e: Event) => setPref((e as CustomEvent<ThemePref>).detail);
    window.addEventListener("theme:change", h);
    return () => window.removeEventListener("theme:change", h);
  }, []);
  useEffect(() => {
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const h = () => apply("system", true);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, [pref]);
  const set = (p: ThemePref) => {
    setPref(p);
    try {
      localStorage.setItem(KEY, p);
    } catch {
      /* private mode */
    }
    apply(p, true);
    window.dispatchEvent(new CustomEvent("theme:change", { detail: p }));
  };
  return [pref, set] as const;
}

const OPTIONS: { v: ThemePref; label: string; icon: typeof Sun }[] = [
  { v: "light", label: "Svijetla", icon: Sun },
  { v: "dark", label: "Tamna", icon: Moon },
  { v: "system", label: "Sustav", icon: Monitor },
];

/** Segmented theme switch (Svijetla / Tamna / Sustav). */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [pref, set] = useTheme();
  // the server cannot know localStorage → render the selection only after mount
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <div role="radiogroup" aria-label="Tema" className="flex rounded-xl border border-line bg-raised/60 p-1">
      {OPTIONS.map((o) => {
        const active = mounted && pref === o.v;
        return (
          <button
            key={o.v}
            role="radio"
            aria-checked={active}
            title={`Tema: ${o.label}`}
            onClick={() => set(o.v)}
            className={cx("focus-ring flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11.5px] font-medium transition", active ? "bg-panel text-fg shadow-sm ring-1 ring-line-strong" : "text-subtle hover:text-fg")}
          >
            <o.icon className={cx("size-3.5", active && "text-lime")} />
            {!compact && o.label}
          </button>
        );
      })}
    </div>
  );
}
