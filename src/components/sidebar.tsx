"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Boxes, CalendarDays, Compass, Gauge, GalleryVerticalEnd, Home, Plus, Search, Settings2, Sparkles } from "lucide-react";
import type { FeatureKey } from "@/lib/features";
import type { ProviderStatus } from "@/lib/util/env";
import { useFeatures } from "./features";
import { openSearch } from "./global-search";
import { ThemeToggle } from "./theme";
import { cx } from "./ui";

type Item = { href: string; label: string; icon: typeof Home; tint: string; hover: string; feature?: FeatureKey; match?: (p: string) => boolean; divider?: boolean };
const NAV: Item[] = [
  { href: "/", label: "Kampanje", icon: Home, tint: "text-lime bg-lime/12", hover: "group-hover:text-lime", match: (p) => p === "/" || (p.startsWith("/campaigns/") && !p.endsWith("/new")) },
  { href: "/posts", label: "Objave", icon: GalleryVerticalEnd, tint: "text-pink bg-pink/12", hover: "group-hover:text-pink" },
  { href: "/calendar", label: "Kalendar", icon: CalendarDays, tint: "text-info bg-info/12", hover: "group-hover:text-info", feature: "calendar" },
  { href: "/brands", label: "Brendovi", icon: Boxes, tint: "text-violet bg-violet/12", hover: "group-hover:text-violet" },
  { href: "/settings", label: "Postavke", icon: Settings2, tint: "text-lime bg-lime/12", hover: "group-hover:text-lime", divider: true },
  { href: "/admin", label: "Admin · limiti", icon: Gauge, tint: "text-review bg-review/12", hover: "group-hover:text-review" },
];

const strip = (l: string) => l.replace(/ \(.*\)$/, "");

export function Sidebar({ status }: { status: ProviderStatus }) {
  const path = usePathname() ?? "/";
  const { features } = useFeatures();
  const nav = NAV.filter((n) => !n.feature || features[n.feature]);
  const live = status.text.live && status.image.live;
  return (
    <>
      <aside className="sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur lg:z-auto lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-2.5 px-4 py-3 lg:px-5 lg:pb-4 lg:pt-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-lime via-lime to-info text-on-accent shadow-[0_6px_20px_-6px_var(--color-lime)]">
              <Sparkles className="size-[18px]" />
            </span>
            <span>
              <span className="block font-display text-[15.5px] font-bold leading-none tracking-tight">AI Social Studio</span>
              <span className="mt-1 block text-[10.5px] uppercase tracking-[0.16em] text-subtle">brend → 3 objave</span>
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-1.5 lg:hidden">
            {features.search && <button onClick={openSearch} aria-label="Traži" className="focus-ring grid size-9 place-items-center rounded-xl border border-line text-muted"><Search className="size-4" /></button>}
            <Link href="/admin" aria-label="Admin" className={cx("focus-ring grid size-9 place-items-center rounded-xl border border-line", path.startsWith("/admin") ? "text-review" : "text-muted")}><Gauge className="size-4" /></Link>
            <ThemeToggle compact />
          </div>
        </div>

        <div className="hidden space-y-2 px-4 pb-3 lg:block">
          <Link href="/campaigns/new" data-tour="new-campaign" className="focus-ring flex h-10 items-center justify-center gap-2 rounded-xl bg-lime text-sm font-semibold text-on-accent shadow-[0_10px_30px_-12px_var(--color-lime)] transition hover:bg-lime-hover">
            <Plus className="size-4" /> Nova kampanja
          </Link>
          {features.search && (
            <button onClick={openSearch} data-tour="search" className="focus-ring flex h-9 w-full items-center gap-2 rounded-xl border border-line bg-panel/70 px-3 text-[13px] text-subtle transition hover:border-line-strong hover:text-fg">
              <Search className="size-4" /> Traži…
              <kbd className="ml-auto rounded-md border border-line-strong bg-raised px-1.5 text-[10.5px] text-muted">Ctrl K</kbd>
            </button>
          )}
        </div>

        <nav data-tour="nav" className="hidden flex-col px-3 lg:flex">
          {nav.map((n) => {
            const active = n.match ? n.match(path) : path.startsWith(n.href);
            return (
              <div key={n.href}>
                {n.divider && <div className="mx-3 my-2 border-t border-line" />}
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={cx("focus-ring group relative mb-0.5 flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-[13.5px] transition-colors", active ? "bg-raised font-medium text-fg" : "text-muted hover:bg-raised/60 hover:text-fg")}
                >
                  {active && <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-lime" />}
                  <span className={cx("grid size-7 place-items-center rounded-lg transition", active ? n.tint : cx("bg-raised text-subtle", n.hover))}>
                    <n.icon className="size-4" />
                  </span>
                  {n.label}
                </Link>
              </div>
            );
          })}
        </nav>

        <div className="mt-auto hidden space-y-2.5 px-4 pb-5 pt-4 lg:block">
          {features.assistant && (
            <button data-tour="assistant" onClick={() => window.dispatchEvent(new Event("assistant:open"))} className="focus-ring flex w-full items-center gap-2.5 rounded-xl border border-line bg-gradient-to-br from-lime/10 via-panel to-info/10 px-3 py-2 text-left text-[13px] transition hover:border-lime/40">
              <Bot className="size-4 text-lime" /> <span className="flex-1 font-medium">AI asistent</span>
              <kbd className="rounded-md border border-line-strong bg-raised px-1.5 text-[10.5px] text-muted">Ctrl J</kbd>
            </button>
          )}
          <Link href="/admin" title={`Tekst: ${status.text.label} · Slike: ${status.image.label}`} className="flex items-center gap-2 rounded-xl px-1 text-[11.5px] text-subtle hover:text-fg">
            <span className={cx("size-1.5 shrink-0 rounded-full", live ? "bg-lime shadow-[0_0_8px_var(--color-lime)]" : "bg-review")} />
            <span className="truncate">{strip(status.text.label)} · {strip(status.image.label)}</span>
          </Link>
          <div data-tour="theme" className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><ThemeToggle compact /></div>
            {features.tour && (
              <button onClick={() => window.dispatchEvent(new Event("tour:start"))} title="Pokreni vodič kroz aplikaciju" aria-label="Vodič" className="focus-ring grid h-[38px] w-10 place-items-center rounded-xl border border-line text-muted hover:border-lime/40 hover:text-lime">
                <Compass className="size-4" />
              </button>
            )}
          </div>
        </div>
      </aside>
      {/* outside <aside>: its backdrop-filter would make it the containing block of this fixed bar */}
      <MobileTabs path={path} calendar={features.calendar} />
    </>
  );
}

/** Bottom tab bar on phones (the sidebar becomes a compact sticky header). */
function MobileTabs({ path, calendar }: { path: string; calendar: boolean }) {
  const tabs = [
    { href: "/", label: "Kampanje", icon: Home, active: path === "/" || (path.startsWith("/campaigns/") && !path.endsWith("/new")) },
    { href: "/posts", label: "Objave", icon: GalleryVerticalEnd, active: path.startsWith("/posts") },
    { href: "/campaigns/new", label: "Nova", icon: Plus, active: path === "/campaigns/new", primary: true },
    calendar ? { href: "/calendar", label: "Kalendar", icon: CalendarDays, active: path.startsWith("/calendar") } : { href: "/brands", label: "Brendovi", icon: Boxes, active: path.startsWith("/brands") },
    { href: "/settings", label: "Postavke", icon: Settings2, active: path.startsWith("/settings") },
  ];
  return (
    <nav aria-label="Glavna navigacija" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {tabs.map((t) =>
          "primary" in t && t.primary ? (
            <Link key={t.href} href={t.href} aria-label="Nova kampanja" className="flex flex-col items-center justify-center py-1.5">
              <span className="grid size-11 -translate-y-3 place-items-center rounded-2xl bg-lime text-on-accent shadow-[0_8px_24px_-8px_var(--color-lime)] ring-4 ring-base"><Plus className="size-5" /></span>
              <span className="-mt-2.5 text-[10.5px] text-muted">{t.label}</span>
            </Link>
          ) : (
            <Link key={t.href} href={t.href} aria-current={t.active ? "page" : undefined} className={cx("flex flex-col items-center justify-center gap-0.5 py-2 text-[10.5px]", t.active ? "text-lime" : "text-muted")}>
              <t.icon className="size-5" />
              {t.label}
            </Link>
          ),
        )}
      </div>
    </nav>
  );
}
