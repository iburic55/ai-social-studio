"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Boxes, Gauge, GalleryVerticalEnd, LayoutDashboard, Plus, Sparkles } from "lucide-react";
import type { ProviderStatus } from "@/lib/util/env";
import { cx } from "./ui";

const NAV = [
  { href: "/", label: "Kampanje", icon: LayoutDashboard },
  { href: "/posts", label: "Objave", icon: GalleryVerticalEnd },
  { href: "/brands", label: "Brendovi", icon: Boxes },
  { href: "/campaigns/new", label: "Nova kampanja", icon: Plus },
  { href: "/admin", label: "Admin · limiti", icon: Gauge },
];

function Dot({ live }: { live: boolean }) {
  return <span className={cx("inline-block size-1.5 rounded-full", live ? "bg-lime shadow-[0_0_8px_#c6f432]" : "bg-review")} />;
}

export function Sidebar({ status }: { status: ProviderStatus }) {
  const path = usePathname();
  return (
    <aside className="border-b border-line bg-ink/80 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
      <div className="flex items-center gap-2.5 px-5 py-4 lg:py-6">
        <div className="grid size-8 place-items-center rounded-lg bg-lime text-ink">
          <Sparkles className="size-4" />
        </div>
        <div>
          <div className="font-display text-[15px] font-bold leading-none tracking-tight">AI Social Studio</div>
          <div className="mt-1 text-[10.5px] uppercase tracking-[0.16em] text-subtle">v2.0 · content OS</div>
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0">
        {NAV.map((n) => {
          const active = n.href === "/" ? path === "/" || path.startsWith("/campaigns/") && !path.endsWith("/new") : path.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} className={cx("focus-ring flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors", active ? "bg-raised text-fg" : "text-muted hover:bg-raised/60 hover:text-fg")}>
              <n.icon className={cx("size-4", active && "text-lime")} />
              {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto hidden space-y-2 border-t border-line px-5 py-5 text-[12px] lg:block">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-subtle">Provideri</div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted">Tekst</span>
          <span className="flex items-center gap-1.5">
            <Dot live={status.text.live} />
            {status.text.label.replace(/ \(.*\)$/, "")}{status.text.free ? " · free" : ""}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted">Slike</span>
          <span className="flex items-center gap-1.5">
            <Dot live={status.image.live} />
            {status.image.label.replace(/ \(.*\)$/, "")}{status.image.free ? " · free" : ""}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted">Podaci</span>
          <span className="flex items-center gap-1.5">
            <Dot live={status.data.backend === "supabase"} />
            {status.data.backend === "supabase" ? "Supabase" : "Lokalno"}
          </span>
        </div>
        {status.text.provider === "pollinations" && (
          <p className="pt-2 leading-snug text-subtle">
            Besplatni AI bez ključa: ~45 s po AI odgovoru. Za brži rad dodaj besplatni <span className="text-muted">GEMINI_API_KEY</span> ili <span className="text-muted">GROQ_API_KEY</span> u .env.local.
          </p>
        )}
        {(!status.text.live || !status.image.live) && <p className="pt-2 leading-snug text-subtle">Mock način je jasno označen u svim rezultatima. Ključevi (opcionalno) se dodaju u .env.local.</p>}
      </div>
    </aside>
  );
}
