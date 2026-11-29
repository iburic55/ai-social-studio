"use client";
import { useState } from "react";
import { Check, ExternalLink, Loader2, PackageSearch, Plus, Search } from "lucide-react";
import { Badge, Button, Input, api, cx, useToast } from "./ui";

type Found = { url: string; name: string; image: string; description: string; price: string; structured: boolean; category: string; alreadyAdded: boolean };
type Result = { method: string; steps: string[]; scanned: number; products: Found[] };

/**
 * "Pronađi proizvode na stranici": lists the product pages found on the brand's website, the user ticks
 * the ones to add. Each added product is researched from its official page and (optionally) its official
 * image is imported as the packshot. onAdded receives the new product ids (e.g. to put them in a campaign).
 */
export function ProductDiscovery({ brandId, website, onAdded, compact = false }: { brandId: string; website: string; onAdded: (ids: string[]) => void | Promise<void>; compact?: boolean }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [packshot, setPackshot] = useState(true);
  const [adding, setAdding] = useState<{ done: number; total: number; current: string } | null>(null);

  const search = async () => {
    setBusy(true);
    setPicked(new Set());
    try {
      setRes(await api<Result>(`/api/brands/${brandId}/discover-products`, { method: "POST", json: { q: q.trim() || undefined } }));
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const list = res!.products.filter((p) => picked.has(p.url));
    const ids: string[] = [];
    const warnings: string[] = [];
    for (const [i, p] of list.entries()) {
      setAdding({ done: i, total: list.length, current: p.name });
      try {
        const prod = await api<{ id: string }>(`/api/brands/${brandId}/products`, { method: "POST", json: { name: p.name, url: p.url } });
        ids.push(prod.id);
        const r = await api<{ status: string; warnings: string[] }>(`/api/products/${prod.id}/research`, { method: "POST" });
        warnings.push(...r.warnings.filter((w) => !/packshot/i.test(w) || !packshot));
        if (packshot && p.image) await api(`/api/products/${prod.id}/import-image`, { method: "POST", json: { url: p.image, notes: "Službena slika sa stranice proizvoda (og:image / JSON-LD) — provjeri da odgovara varijanti." } }).catch((e) => warnings.push(`${p.name}: slika nije uvezena (${(e as Error).message})`));
      } catch (e) {
        warnings.push(`${p.name}: ${(e as Error).message}`);
      }
    }
    setAdding(null);
    setRes((r) => r && { ...r, products: r.products.map((p) => (picked.has(p.url) ? { ...p, alreadyAdded: true } : p)) });
    setPicked(new Set());
    toast(`Dodano ${ids.length} proizvoda${packshot ? " sa službenim slikama" : ""}.${warnings.length ? ` ${warnings.length} napomena — vidi kartice proizvoda.` : ""}`, ids.length ? "ok" : "err");
    await onAdded(ids);
  };

  const selectable = res?.products.filter((p) => !p.alreadyAdded) ?? [];
  return (
    <div className="rounded-2xl border border-lime/25 bg-lime/[0.04] p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-lime/15 text-lime"><PackageSearch className="size-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <div className="font-display text-[15px] font-semibold">Pronađi proizvode na stranici</div>
          <div className="truncate text-[12px] text-muted">Pretražuje {website || "web-stranicu brenda"} · označi proizvode i dodaj ih jednim klikom</div>
        </div>
      </div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Što tražiš? npr. protein, džem, sok (prazno = sve)" className="pl-9" />
        </div>
        <Button type="submit" variant="primary" loading={busy} icon={<PackageSearch className="size-4" />}>
          {busy ? "Pretražujem stranicu…" : "Pronađi proizvode"}
        </Button>
      </form>
      {busy && <p className="mt-2 text-[12px] text-subtle">Otvaram stranice s popisom proizvoda i provjeravam svaku stranicu proizvoda (obično 10–20 s)…</p>}

      {res && (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <span><b className="text-fg">{res.products.length}</b> proizvoda</span>
            <span className="text-subtle">· {res.steps.join(" · ")}</span>
            {selectable.length > 0 && (
              <button type="button" className="ml-auto text-lime hover:underline" onClick={() => setPicked(picked.size === selectable.length ? new Set() : new Set(selectable.map((p) => p.url)))}>
                {picked.size === selectable.length ? "Poništi odabir" : "Označi sve"}
              </button>
            )}
          </div>
          {res.products.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line-strong p-4 text-center text-[13px] text-muted">Na stranici nisu pronađene stranice proizvoda. Pokušaj s drugom riječi ili zalijepi URL stranice proizvoda ispod.</p>
          ) : (
            <div className={cx("grid max-h-[460px] gap-2 overflow-y-auto pr-1", compact ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3")}>
              {res.products.map((p) => {
                const on = picked.has(p.url);
                return (
                  <button
                    key={p.url}
                    type="button"
                    disabled={p.alreadyAdded}
                    onClick={() => setPicked((s) => { const n = new Set(s); if (on) n.delete(p.url); else n.add(p.url); return n; })}
                    className={cx("group flex gap-3 rounded-xl border p-2.5 text-left transition", p.alreadyAdded ? "cursor-default border-line bg-raised/40 opacity-60" : on ? "border-lime bg-lime/10" : "border-line bg-panel hover:border-line-strong")}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.image ? <img src={p.image} alt="" className="size-16 shrink-0 rounded-lg bg-white object-contain p-1" loading="lazy" referrerPolicy="no-referrer" /> : <span className="size-16 shrink-0 rounded-lg bg-raised" />}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-1.5">
                        <span className="line-clamp-2 flex-1 text-[13px] font-medium leading-snug">{p.name}</span>
                        <span className={cx("grid size-5 shrink-0 place-items-center rounded-md border", p.alreadyAdded ? "border-pass/40 bg-pass/15 text-pass" : on ? "border-lime bg-lime text-on-accent" : "border-line-strong")}>{(on || p.alreadyAdded) && <Check className="size-3.5" />}</span>
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        {p.price && <span className="text-[12px] font-semibold text-fg">{p.price}</span>}
                        <Badge tone={p.structured ? "pass" : "info"}>{p.structured ? "JSON-LD" : "HTML"}</Badge>
                        {p.alreadyAdded && <Badge tone="muted">već dodano</Badge>}
                      </span>
                      <a href={p.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-subtle hover:text-lime">
                        {p.category || new URL(p.url).pathname} <ExternalLink className="size-3 shrink-0" />
                      </a>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {selectable.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
              <label className="flex items-center gap-2 text-[12.5px] text-muted">
                <input type="checkbox" checked={packshot} onChange={(e) => setPackshot(e.target.checked)} className="accent-[var(--color-lime)]" />
                Uvezi službenu sliku kao packshot
              </label>
              <Button className="ml-auto" variant="primary" disabled={!picked.size || Boolean(adding)} icon={adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} onClick={add}>
                {adding ? `Dodajem ${adding.done + 1}/${adding.total}: ${adding.current.slice(0, 24)}…` : `Dodaj odabrane (${picked.size})`}
              </Button>
            </div>
          )}
          <p className="mt-2 text-[11.5px] text-subtle">JSON-LD = strukturirani podaci (najpouzdanije). HTML = naziv, slika, sastojci i tablica izvučeni sa stranice; provjeri ih prema etiketi.</p>
        </div>
      )}
    </div>
  );
}
