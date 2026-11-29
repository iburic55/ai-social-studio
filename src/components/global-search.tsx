"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Boxes, CalendarDays, Compass, CornerDownLeft, Gauge, GalleryVerticalEnd, Home, Loader2, Moon, Plus, Rocket, Search, Store, Sun, type LucideIcon } from "lucide-react";
import { api, cx } from "./ui";
import { useTheme } from "./theme";

type Hit = { id: string; title: string; sub: string; text?: string; campaignId?: string };
type Index = { brands: Hit[]; campaigns: Hit[]; posts: Hit[] };
type Item = { key: string; group: string; icon: LucideIcon; title: string; sub?: string; run: () => void; hay: string };

/** lower-case, no diacritics — "kreatin" matches "Kreatin", "cokolada" matches "čokolada" */
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

export const openSearch = () => window.dispatchEvent(new Event("search:open"));

/** App-wide Ctrl+K palette: pages, actions, brands, campaigns and posts (incl. caption text). */
export function GlobalSearch() {
  const router = useRouter();
  const path = usePathname() ?? "/";
  const [, setTheme] = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [index, setIndex] = useState<Index | null>(null);
  const [loading, setLoading] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setIndex(await api<Index>("/api/search"));
    } catch {
      setIndex({ brands: [], campaigns: [], posts: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const show = () => {
      setOpen(true);
      setQ("");
      load();
    };
    const key = (e: KeyboardEvent) => {
      if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) return;
      // the campaign workspace has its own Ctrl+K palette (with a link to this one)
      if (/^\/campaigns\/[0-9a-f-]{36}/.test(window.location.pathname)) return;
      e.preventDefault();
      setOpen((o) => {
        if (!o) {
          setQ("");
          load();
        }
        return !o;
      });
    };
    window.addEventListener("keydown", key);
    window.addEventListener("search:open", show);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("search:open", show);
    };
  }, [load]);
  useEffect(() => setOpen(false), [path]);

  const items = useMemo<Item[]>(() => {
    const go = (href: string) => () => {
      setOpen(false);
      router.push(href);
    };
    const pages: Item[] = [
      { key: "p:/", group: "Stranice", icon: Home, title: "Početna · kampanje", run: go("/"), hay: "pocetna kampanje home dashboard" },
      { key: "p:/posts", group: "Stranice", icon: GalleryVerticalEnd, title: "Objave", run: go("/posts"), hay: "objave biblioteka posts" },
      { key: "p:/calendar", group: "Stranice", icon: CalendarDays, title: "Kalendar objava", run: go("/calendar"), hay: "kalendar raspored planiranje datum ics" },
      { key: "p:/brands", group: "Stranice", icon: Boxes, title: "Brendovi", run: go("/brands"), hay: "brendovi brands" },
      { key: "p:/admin", group: "Stranice", icon: Gauge, title: "Admin · limiti i API ključevi", run: go("/admin"), hay: "admin limiti kljucevi api potrosnja lozinka" },
      { key: "a:new-campaign", group: "Radnje", icon: Plus, title: "Nova kampanja", run: go("/campaigns/new"), hay: "nova kampanja kreiraj" },
      { key: "a:new-brand", group: "Radnje", icon: Store, title: "Novi brend (AI istraži web)", run: go("/brands/new"), hay: "novi brend dodaj ai istrazi web instagram" },
      { key: "a:assistant", group: "Radnje", icon: Bot, title: "Otvori AI asistenta", sub: "Ctrl+J", run: () => { setOpen(false); window.dispatchEvent(new Event("assistant:open")); }, hay: "ai asistent chatbot pomoc" },
      { key: "a:tour", group: "Radnje", icon: Compass, title: "Pokreni vodič kroz aplikaciju", run: () => { setOpen(false); window.dispatchEvent(new Event("tour:start")); }, hay: "vodic pomoc tour upute kako" },
      { key: "a:light", group: "Radnje", icon: Sun, title: "Svijetla tema", run: () => { setTheme("light"); setOpen(false); }, hay: "svijetla tema light" },
      { key: "a:dark", group: "Radnje", icon: Moon, title: "Tamna tema", run: () => { setTheme("dark"); setOpen(false); }, hay: "tamna tema dark" },
    ];
    const data: Item[] = index
      ? [
          ...index.campaigns.map((c) => ({ key: `c:${c.id}`, group: "Kampanje", icon: Rocket, title: c.title, sub: c.sub, run: go(`/campaigns/${c.id}`), hay: `${c.title} ${c.sub}` })),
          ...index.posts.map((p) => ({ key: `o:${p.id}`, group: "Objave", icon: GalleryVerticalEnd, title: p.title, sub: p.sub, run: go(`/campaigns/${p.campaignId}`), hay: `${p.title} ${p.sub} ${p.text ?? ""}` })),
          ...index.brands.map((b) => ({ key: `b:${b.id}`, group: "Brendovi", icon: Boxes, title: b.title, sub: b.sub, run: go(`/brands/${b.id}`), hay: `${b.title} ${b.sub}` })),
        ]
      : [];
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    if (!tokens.length) return [...pages, ...data.filter((d) => d.group === "Kampanje").slice(0, 5)];
    const score = (i: Item) => {
      const t = norm(i.title);
      const h = norm(`${i.title} ${i.sub ?? ""} ${i.hay}`);
      if (!tokens.every((k) => h.includes(k))) return -1;
      return (t.startsWith(tokens[0]) ? 3 : 0) + (tokens.every((k) => t.includes(k)) ? 2 : 0) + (i.group === "Stranice" || i.group === "Radnje" ? 0.5 : 0);
    };
    return [...pages, ...data]
      .map((i) => [i, score(i)] as const)
      .filter(([, s]) => s >= 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([i]) => i);
  }, [index, q, router, setTheme]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!open) return null;
  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-scrim/60 p-4 pt-[10vh] backdrop-blur-sm" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Pretraga" className="rise glass w-full max-w-2xl overflow-hidden rounded-2xl border border-line-strong shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          {loading ? <Loader2 className="size-5 animate-spin text-lime" /> : <Search className="size-5 text-muted" />}
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              if (e.key === "Enter") items[sel]?.run();
              if (e.key === "Escape") setOpen(false);
            }}
            placeholder="Traži kampanje, objave, brendove, radnje…"
            aria-label="Pretraga"
            className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-subtle"
          />
          <kbd className="rounded border border-line-strong px-1.5 text-[10.5px] text-subtle">esc</kbd>
        </div>
        <ul ref={list} className="max-h-[56vh] overflow-auto p-2">
          {items.map((i, n) => {
            const header = i.group !== lastGroup ? (lastGroup = i.group) : null;
            return (
              <li key={i.key}>
                {header && <div className="px-3 pb-1 pt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-subtle">{header}</div>}
                <button data-i={n} onMouseMove={() => setSel(n)} onClick={i.run} className={cx("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left", n === sel ? "bg-lime/10" : "")}>
                  <span className={cx("grid size-8 shrink-0 place-items-center rounded-lg", n === sel ? "bg-lime text-on-accent" : "bg-raised text-muted")}><i.icon className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] text-fg">{i.title}</span>
                    {i.sub && <span className="block truncate text-[12px] text-subtle">{i.sub}</span>}
                  </span>
                  {n === sel && <CornerDownLeft className="size-4 text-subtle" />}
                </button>
              </li>
            );
          })}
          {!items.length && <li className="px-3 py-8 text-center text-sm text-subtle">{loading ? "Učitavam kampanje, objave i brendove…" : `Nema rezultata za „${q}”`}</li>}
        </ul>
        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-subtle">
          <span><kbd className="rounded border border-line-strong px-1">↑</kbd> <kbd className="rounded border border-line-strong px-1">↓</kbd> odabir</span>
          <span><kbd className="rounded border border-line-strong px-1">Enter</kbd> otvori</span>
          <span className="ml-auto">Traži i po tekstu captiona i hashtagovima</span>
        </div>
      </div>
    </div>
  );
}
