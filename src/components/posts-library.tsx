"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Copy, Download, ExternalLink, Search } from "lucide-react";
import { Badge, cx, useToast } from "./ui";

export type PostCard = {
  id: string;
  campaignId: string;
  campaignName: string;
  brandName: string;
  isDemo: boolean;
  order: number;
  title: string;
  format: string;
  funnel: string;
  objective: string;
  status: string;
  origin: string;
  caption: string;
  hashtags: string[];
  cover: { id: string; version: number } | null;
  slideCount: number;
  storyCount: number;
  fail: number;
  review: number;
  updatedAt: string;
  exportId: string | null;
};

const STATUS: Record<string, [string, "pass" | "fail" | "muted"]> = { approved: ["Odobreno", "pass"], rejected: ["Odbijeno", "fail"], draft: ["Nacrt", "muted"] };
const ORIGIN: Record<string, string> = { live: "AI", mock: "Mock", demo: "Demo", human: "Ručno uređeno", deterministic: "Pravila" };
const FORMAT: Record<string, string> = { carousel: "Karusel", single: "Slika", story: "Story" };

export function PostsLibrary({ cards }: { cards: PostCard[] }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [brand, setBrand] = useState("");
  const [fmt, setFmt] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const brands = [...new Set(cards.map((c) => c.brandName))];
  const shown = useMemo(
    () =>
      cards.filter(
        (c) =>
          (!brand || c.brandName === brand) &&
          (!fmt || c.format === fmt) &&
          (!q || `${c.title} ${c.caption} ${c.campaignName} ${c.hashtags.join(" ")}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [cards, q, brand, fmt],
  );

  if (!cards.length)
    return (
      <div className="rounded-2xl border border-dashed border-line-strong p-10 text-center text-muted">
        Još nema objava. Napravi kampanju i pokreni autopilot — objave će se pojaviti ovdje.{" "}
        <Link href="/campaigns/new" className="text-lime hover:underline">Nova kampanja →</Link>
      </div>
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Traži po naslovu, captionu, hashtagu…" className="h-10 w-full rounded-lg border border-line-strong bg-raised pl-9 pr-3 text-sm outline-none focus:border-lime/50" />
        </div>
        <select value={brand} onChange={(e) => setBrand(e.target.value)} className="h-10 rounded-lg border border-line-strong bg-raised px-3 text-sm">
          <option value="">Svi brendovi</option>
          {brands.map((b) => <option key={b}>{b}</option>)}
        </select>
        <div className="flex rounded-lg border border-line-strong p-0.5">
          {["", "carousel", "single", "story"].map((f) => (
            <button key={f} onClick={() => setFmt(f)} className={cx("rounded-md px-3 py-1.5 text-[12.5px]", fmt === f ? "bg-raised text-fg" : "text-muted hover:text-fg")}>
              {f ? FORMAT[f] : "Sve"}
            </button>
          ))}
        </div>
        <span className="text-[12.5px] text-subtle">{shown.length} / {cards.length} objava</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((c) => {
          const [sl, tone] = STATUS[c.status] ?? [c.status, "muted"];
          const full = [c.caption, c.hashtags.join(" ")].filter(Boolean).join("\n\n");
          return (
            <div key={c.id} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-panel transition hover:border-lime/40">
              <Link href={`/campaigns/${c.campaignId}`} className="relative block aspect-[4/5] overflow-hidden bg-raised">
                {c.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/slides/${c.cover.id}/render?v=${c.cover.version}`} alt={c.title} loading="lazy" className="size-full object-cover transition duration-300 group-hover:scale-[1.02]" />
                ) : (
                  <div className="grid size-full place-items-center text-[13px] text-subtle">Slajdovi još nisu složeni</div>
                )}
              </Link>
              <div className="flex flex-1 flex-col p-4">
                <div className="mb-1 flex flex-wrap items-center gap-1">
                  <Badge tone="lime">Objava {c.order + 1}</Badge>
                  {c.isDemo && <Badge tone="info">Demo</Badge>}
                  <Badge tone={tone}>{sl}</Badge>
                  <Badge tone="muted">{FORMAT[c.format] ?? c.format} · {c.slideCount}{c.storyCount ? ` + ${c.storyCount} story` : ""}</Badge>
                  <Badge tone="muted">{ORIGIN[c.origin] ?? c.origin}</Badge>
                  {c.fail > 0 && <Badge tone="fail">{c.fail} FAIL</Badge>}
                  {c.review > 0 && <Badge tone="review">{c.review} pregled</Badge>}
                </div>
                <div className="font-display text-[16px] font-semibold leading-snug">{c.title}</div>
                <div className="text-[12px] text-subtle">{c.brandName} · {c.campaignName}</div>
                <p className="mt-2 line-clamp-4 whitespace-pre-line text-[13px] text-muted">{c.caption || "Caption još nije napisan."}</p>
                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                  <Link href={`/campaigns/${c.campaignId}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-lime px-3 text-[12.5px] font-medium text-on-accent hover:bg-lime-hover">
                    <ExternalLink className="size-3.5" /> Uredi
                  </Link>
                  <button
                    disabled={!full}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(full);
                        setCopied(c.id);
                        setTimeout(() => setCopied(null), 1500);
                      } catch {
                        toast("Kopiranje nije dopušteno u ovom pregledniku.", "err");
                      }
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[12.5px] hover:border-subtle disabled:opacity-40"
                  >
                    {copied === c.id ? <Check className="size-3.5 text-pass" /> : <Copy className="size-3.5" />} Caption
                  </button>
                  {c.cover && (
                    <a href={`/api/slides/${c.cover.id}/render?v=${c.cover.version}&format=png&download=1`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[12.5px] hover:border-subtle">
                      <Download className="size-3.5" /> PNG
                    </a>
                  )}
                  {c.exportId && (
                    <a href={`/api/exports/${c.exportId}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[12.5px] hover:border-subtle" title="Zadnji export kampanje (ZIP)">
                      <Download className="size-3.5" /> ZIP
                    </a>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
