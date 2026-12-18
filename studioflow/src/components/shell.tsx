"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Archive, CalendarDays, FolderOpen, LayoutGrid, Palette, Sparkles, Menu, X } from "lucide-react";
import { ToastProvider } from "./ui";
import { api } from "@/lib/client";
import type { SystemInfo } from "@/lib/types";
import { cx } from "@/lib/util";

const NAV = [
  { href: "/", label: "Početna", icon: LayoutGrid },
  { href: "/projects", label: "Projekti", icon: FolderOpen },
  { href: "/create", label: "AI Creator", icon: Sparkles },
  { href: "/archive", label: "Arhiva", icon: Archive },
  { href: "/planner", label: "Planer", icon: CalendarDays },
  { href: "/brand", label: "Brand Studio", icon: Palette },
];

export function Logo({ light = true }: { light?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0">
        <rect width="32" height="32" rx="9" fill={light ? "#2a241d" : "#16130f"} />
        <circle cx="16" cy="16" r="7.5" fill="none" stroke="#c9a66b" strokeWidth="2.2" />
        <circle cx="16" cy="16" r="2.6" fill="#c9a66b" />
      </svg>
      <span className={cx("leading-none", light ? "text-ivory" : "text-ink")}>
        <span className="h-display text-[22px] font-semibold">StudioFlow</span>
        <span className="ml-1 text-[11px] tracking-[0.2em] text-gold-2 font-semibold align-top">AI</span>
      </span>
    </Link>
  );
}

function useSystem() {
  const [sys, setSys] = useState<SystemInfo | null>(null);
  useEffect(() => {
    api<SystemInfo>("/api/system").then(setSys).catch(() => setSys(null));
  }, []);
  return sys;
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const sys = useSystem();
  const [menu, setMenu] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const editor = path.startsWith("/editor");
  useEffect(() => setMenu(false), [path]);

  return (
    <ToastProvider>
      <div className="min-h-full lg:pl-[248px]">
        {/* desktop sidebar */}
        <aside className="hidden lg:flex fixed inset-y-0 left-0 w-[248px] bg-ink text-ivory flex-col px-4 py-6 z-30">
          <div className="px-2">
            <Logo />
          </div>
          <nav className="mt-10 flex flex-col gap-1">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cx("flex items-center gap-3 px-3 h-11 rounded-xl text-[14px] transition", active(n.href) ? "bg-ink-3 text-white" : "text-[#b9ae9f] hover:text-white hover:bg-ink-2")}
              >
                <n.icon className={cx("size-[18px]", active(n.href) && "text-gold-2")} />
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto rounded-2xl border border-line-dark p-4 text-[12px] text-[#a59a8b] space-y-1.5">
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#7d7266] mb-2">Status sustava</div>
            <StatusRow ok={sys?.ffmpeg} label={sys?.ffmpeg ? "MP4 export spreman" : "FFmpeg nije dostupan"} />
            <StatusRow ok={sys?.ai === "openai"} warn label={sys?.ai === "openai" ? `AI tekstovi: ${sys.aiModel}` : "AI tekstovi: demo način"} />
            <StatusRow ok label={sys?.storage === "supabase" ? "Pohrana: Supabase" : "Pohrana: lokalno"} />
          </div>
        </aside>

        {/* mobile top bar */}
        {!editor && (
          <header className="lg:hidden sticky top-0 z-30 bg-ink/95 backdrop-blur text-ivory h-14 px-4 flex items-center justify-between" style={{ paddingTop: "env(safe-area-inset-top)" }}>
            <Logo />
            <button onClick={() => setMenu(true)} className="size-10 grid place-items-center rounded-xl hover:bg-ink-3" aria-label="Izbornik">
              <Menu className="size-5" />
            </button>
          </header>
        )}
        {menu && (
          <div className="lg:hidden fixed inset-0 z-50 bg-ink text-ivory p-5 animate-fade-up">
            <div className="flex justify-between items-center">
              <Logo />
              <button onClick={() => setMenu(false)} className="size-10 grid place-items-center rounded-xl hover:bg-ink-3" aria-label="Zatvori">
                <X className="size-5" />
              </button>
            </div>
            <nav className="mt-8 flex flex-col gap-1">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className={cx("flex items-center gap-3 px-3 h-14 rounded-xl text-lg", active(n.href) ? "bg-ink-3" : "")}>
                  <n.icon className="size-5 text-gold-2" />
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="mt-8 text-sm text-[#a59a8b] space-y-1.5">
              <StatusRow ok={sys?.ffmpeg} label={sys?.ffmpeg ? "MP4 export spreman" : "FFmpeg nije dostupan"} />
              <StatusRow ok={sys?.ai === "openai"} warn label={sys?.ai === "openai" ? "AI tekstovi: OpenAI" : "AI tekstovi: demo način"} />
            </div>
          </div>
        )}

        <main className={cx(editor ? "" : "px-4 sm:px-6 lg:px-10 py-6 lg:py-10 pb-28 lg:pb-12 max-w-[1400px] mx-auto")}>{children}</main>

        {/* mobile bottom nav */}
        {!editor && (
          <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-line grid grid-cols-5" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
            {[NAV[0], NAV[1], NAV[2], NAV[3], NAV[5]].map((n) => {
              const center = n.href === "/create";
              return (
                <Link key={n.href} href={n.href} className={cx("flex flex-col items-center justify-center h-16 text-[10.5px] gap-1", active(n.href) ? "text-ink" : "text-muted")}>
                  {center ? (
                    <span className="size-11 -mt-5 rounded-2xl bg-ink text-gold-2 grid place-items-center shadow-lg">
                      <n.icon className="size-5" />
                    </span>
                  ) : (
                    <n.icon className={cx("size-5", active(n.href) && "text-gold")} />
                  )}
                  {center ? "Kreiraj" : n.label.replace("Brand Studio", "Brend")}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </ToastProvider>
  );
}

function StatusRow({ ok, warn, label }: { ok?: boolean; warn?: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cx("size-1.5 rounded-full", ok ? "bg-[#7fb38a]" : warn ? "bg-gold-2" : "bg-[#d0705e]")} />
      {label}
    </div>
  );
}
