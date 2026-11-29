"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Boxes, Gauge, GalleryVerticalEnd, Home, Plus, Sparkles, Store } from "lucide-react";
import type { ProviderStatus } from "@/lib/util/env";
import { ThemeToggle } from "./theme";
import { cx } from "./ui";

type Item = { href: string; label: string; icon: typeof Home; tint: string; hover: string; match?: (p: string) => boolean };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Stvaranje",
    items: [
      { href: "/", label: "Početna · kampanje", icon: Home, tint: "text-lime bg-lime/12", hover: "group-hover:text-lime", match: (p) => p === "/" || (p.startsWith("/campaigns/") && !p.endsWith("/new")) },
      { href: "/posts", label: "Objave", icon: GalleryVerticalEnd, tint: "text-pink bg-pink/12", hover: "group-hover:text-pink" },
    ],
  },
  {
    title: "Brend",
    items: [
      { href: "/brands", label: "Brendovi", icon: Boxes, tint: "text-info bg-info/12", hover: "group-hover:text-info", match: (p) => p.startsWith("/brands") && p !== "/brands/new" },
      { href: "/brands/new", label: "Novi brend (AI)", icon: Store, tint: "text-violet bg-violet/12", hover: "group-hover:text-violet" },
    ],
  },
  {
    title: "Sustav",
    items: [{ href: "/admin", label: "Admin · limiti", icon: Gauge, tint: "text-review bg-review/12", hover: "group-hover:text-review" }],
  },
];

function Dot({ live }: { live: boolean }) {
  return <span className={cx("inline-block size-1.5 rounded-full", live ? "bg-lime shadow-[0_0_8px_var(--color-lime)]" : "bg-review")} />;
}

export function Sidebar({ status }: { status: ProviderStatus }) {
  const path = usePathname() ?? "/";
  return (
    <aside className="border-b border-line bg-ink/80 backdrop-blur lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-b-0 lg:border-r">
      <div className="flex items-center gap-2.5 px-5 py-4 lg:pb-5 lg:pt-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-lime via-lime to-info text-on-accent shadow-[0_6px_20px_-6px_var(--color-lime)]">
            <Sparkles className="size-[18px]" />
          </div>
          <div>
            <div className="font-display text-[15.5px] font-bold leading-none tracking-tight">AI Social Studio</div>
            <div className="mt-1 text-[10.5px] uppercase tracking-[0.16em] text-subtle">brend → 3 objave</div>
          </div>
        </Link>
        <div className="ml-auto lg:hidden">
          <ThemeToggle compact />
        </div>
      </div>

      <div className="hidden px-4 pb-4 lg:block">
        <Link href="/campaigns/new" className="focus-ring flex h-11 items-center justify-center gap-2 rounded-xl bg-lime text-sm font-semibold text-on-accent shadow-[0_10px_30px_-12px_var(--color-lime)] transition hover:bg-lime-hover">
          <Plus className="size-4" /> Nova kampanja
        </Link>
      </div>

      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:gap-0 lg:pb-0">
        <Link href="/campaigns/new" className="focus-ring flex items-center gap-2 whitespace-nowrap rounded-lg bg-lime px-3 py-2 text-sm font-medium text-on-accent lg:hidden">
          <Plus className="size-4" /> Nova
        </Link>
        {GROUPS.map((g) => (
          <div key={g.title} className="contents lg:mb-3 lg:block">
            <div className="hidden px-3 pb-1.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-subtle lg:block">{g.title}</div>
            {g.items.map((n) => {
              const active = n.match ? n.match(path) : path.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "focus-ring group relative flex items-center gap-3 whitespace-nowrap rounded-xl px-2.5 py-2 text-[13.5px] transition-colors lg:mb-0.5",
                    active ? "bg-raised font-medium text-fg" : "text-muted hover:bg-raised/60 hover:text-fg",
                  )}
                >
                  {active && <span className="absolute -left-3 top-1/2 hidden h-5 w-1 -translate-y-1/2 rounded-r-full bg-lime lg:block" />}
                  <span className={cx("grid size-7 place-items-center rounded-lg transition", active ? n.tint : cx("bg-raised text-subtle", n.hover))}>
                    <n.icon className="size-4" />
                  </span>
                  {n.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="mt-auto hidden space-y-3 px-4 pb-5 pt-4 lg:block">
        <button
          onClick={() => window.dispatchEvent(new Event("assistant:open"))}
          className="focus-ring group flex w-full items-center gap-3 rounded-2xl border border-line bg-gradient-to-br from-lime/10 via-panel to-info/10 p-3 text-left transition hover:border-lime/40"
        >
          <span className="grid size-9 place-items-center rounded-xl bg-lime text-on-accent"><Bot className="size-[18px]" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold">AI asistent</span>
            <span className="block text-[11.5px] text-subtle">Napiši što želiš napraviti</span>
          </span>
          <kbd className="rounded-md border border-line-strong bg-raised px-1.5 py-0.5 text-[10.5px] text-muted">Ctrl J</kbd>
        </button>

        <div className="rounded-2xl border border-line bg-panel/60 p-3 text-[12px]">
          <div className="mb-2 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.16em] text-subtle">
            Provideri
            <Link href="/admin" className="normal-case tracking-normal text-lime hover:underline">limiti →</Link>
          </div>
          {[
            { k: "Tekst", live: status.text.live, v: `${status.text.label.replace(/ \(.*\)$/, "")}${status.text.free ? " · free" : ""}` },
            { k: "Slike", live: status.image.live, v: `${status.image.label.replace(/ \(.*\)$/, "")}${status.image.free ? " · free" : ""}` },
            { k: "Podaci", live: status.data.backend === "supabase" || status.data.ready, v: status.data.backend === "supabase" ? "Supabase" : "Lokalno" },
          ].map((r) => (
            <div key={r.k} className="flex items-center justify-between gap-2 py-0.5">
              <span className="text-subtle">{r.k}</span>
              <span className="flex min-w-0 items-center gap-1.5 truncate text-muted">
                <Dot live={r.live} />
                <span className="truncate">{r.v}</span>
              </span>
            </div>
          ))}
          {status.text.provider === "pollinations" && <p className="mt-2 leading-snug text-subtle">Bez ključa ~45 s po AI odgovoru. Besplatni Gemini ključ dodaj u Admin → API ključevi.</p>}
        </div>

        <ThemeToggle />
      </div>
    </aside>
  );
}
