"use client";
import { useState } from "react";
import { AlertTriangle, ExternalLink, ImagePlus, RefreshCw, Trash2, Upload } from "lucide-react";
import type { BrandAsset, BrandIntelligence, Product, Source, Statement } from "@/lib/domain/schemas";
import { api, Badge, Button, Card, CardHeader, Empty, Field, Input, ModeBadge, Notice, Select, cx, useToast } from "./ui";

type AssetView = Omit<BrandAsset, "storagePath">;

/* ───────── Sources ───────── */

const SOURCE_STATUS: Record<Source["fetchStatus"], [string, "pass" | "fail" | "review" | "muted"]> = {
  fetched: ["Dohvaćeno", "pass"],
  blocked: ["Blokirano", "fail"],
  unavailable: ["Nedostupno", "fail"],
  not_fetched: ["Nije dohvaćeno", "muted"],
  manual: ["Ručno", "review"],
};

export function SourcesCard({ brandId, sources, onChange }: { brandId: string; sources: Source[]; onChange: () => void }) {
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState("other");
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  return (
    <Card>
      <CardHeader eyebrow="Source register" title="Izvori" subtitle="Svaki činjenični zaključak mora se pozivati na jedan od ovih izvora. Dohvat je SSRF-zaštićen i bilježi vrijeme i hash sadržaja." />
      <div className="divide-y divide-line">
        {sources.length === 0 && <div className="px-5 py-6 text-sm text-muted">Nema izvora.</div>}
        {sources.map((s) => {
          const [label, tone] = SOURCE_STATUS[s.fetchStatus];
          return (
            <div key={s.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={tone}>{label}</Badge>
                  <Badge>{s.kind.replace("_", " ")}</Badge>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-[13px] text-fg hover:text-lime">
                    {s.title || s.url} <ExternalLink className="size-3 shrink-0" />
                  </a>
                </div>
                <div className="mt-1 text-[12px] text-subtle">
                  {s.fetchedAt ? `Dohvaćeno ${new Date(s.fetchedAt).toLocaleString("hr-HR")}` : "Nije dohvaćeno"}
                  {s.httpStatus ? ` · HTTP ${s.httpStatus}` : ""}
                  {s.contentHash ? ` · sha256 ${s.contentHash.slice(0, 10)}…` : ""}
                  <span className="ml-1 font-mono text-[11px] text-subtle/80">· id {s.id.slice(0, 8)}</span>
                </div>
                {s.error && <div className="mt-1 text-[12px] text-review">{s.error}</div>}
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" loading={busy === s.id} icon={<RefreshCw className="size-3.5" />} onClick={async () => {
                  setBusy(s.id);
                  try { await api(`/api/sources/${s.id}`, { method: "POST" }); onChange(); } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(null); }
                }}>Dohvati</Button>
                <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={async () => { await api(`/api/sources/${s.id}`, { method: "DELETE" }); onChange(); }} aria-label="Ukloni izvor" />
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="flex flex-col gap-2 border-t border-line px-5 py-4 sm:flex-row"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy("new");
          try {
            await api(`/api/brands/${brandId}/sources`, { method: "POST", json: { url, kind } });
            setUrl("");
            onChange();
            toast("Izvor dodan i dohvaćen");
          } catch (err) {
            toast((err as Error).message, "err");
          } finally {
            setBusy(null);
          }
        }}
      >
        <Input type="url" required placeholder="https://… (službena stranica, FAQ, primjer objave)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Select value={kind} onChange={(e) => setKind(e.target.value)} className="sm:w-48">
          {["official_website", "product_page", "faq", "instagram", "competitor", "visual_reference", "other"].map((k) => <option key={k} value={k}>{k.replace("_", " ")}</option>)}
        </Select>
        <Button type="submit" loading={busy === "new"}>Dodaj izvor</Button>
      </form>
    </Card>
  );
}

/* ───────── Brand intelligence ───────── */

const KIND: Record<Statement["kind"], [string, "pass" | "info" | "review" | "lime"]> = {
  verified_fact: ["Verified fact", "pass"],
  observation: ["Observation", "info"],
  assumption: ["Assumption", "review"],
  recommendation: ["Recommendation", "lime"],
};
const SECTIONS: [keyof BrandIntelligence, string][] = [
  ["positioning", "Brand positioning"],
  ["toneOfVoice", "Ton komunikacije"],
  ["targetAudience", "Ciljana publika"],
  ["visualIdentity", "Vizualni identitet"],
  ["colorsAndTypography", "Boje i tipografija"],
  ["contentCategories", "Sadržajne kategorije"],
  ["competitiveContext", "Konkurentski kontekst"],
  ["recommendations", "Preporuke"],
];

export function IntelligenceView({ intel, sources }: { intel: BrandIntelligence | null; sources: Source[] }) {
  const [filter, setFilter] = useState<Statement["kind"] | "all">("all");
  if (!intel) return <Empty title="Brand intelligence još nije generiran">Pokreni fazu Brand research u kampanji.</Empty>;
  const all = SECTIONS.flatMap(([k]) => (intel[k] as Statement[]) ?? []);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ModeBadge mode={intel.mode} />
        <span className="text-[12px] text-subtle">generirano {new Date(intel.generatedAt).toLocaleString("hr-HR")}</span>
        <div className="ml-auto flex flex-wrap gap-1">
          {(["all", "verified_fact", "observation", "assumption", "recommendation"] as const).map((k) => (
            <button key={k} onClick={() => setFilter(k)} className={cx("rounded-md border px-2 py-1 text-[11.5px]", filter === k ? "border-lime/40 bg-lime/10 text-lime" : "border-line-strong text-muted hover:text-fg")}>
              {k === "all" ? `Sve (${all.length})` : `${KIND[k][0]} (${all.filter((s) => s.kind === k).length})`}
            </button>
          ))}
        </div>
      </div>
      {intel.limitations.length > 0 && (
        <Notice tone="warn">
          <div className="mb-1 flex items-center gap-1.5 font-semibold"><AlertTriangle className="size-4" /> Ograničenja analize</div>
          <ul className="list-disc space-y-0.5 pl-5">{intel.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </Notice>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {SECTIONS.map(([key, label]) => {
          const items = ((intel[key] as Statement[]) ?? []).filter((s) => filter === "all" || s.kind === filter);
          if (!items.length) return null;
          return (
            <div key={key} className="rounded-xl border border-line bg-ink/40 p-4">
              <div className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</div>
              <ul className="space-y-2.5">
                {items.map((s, i) => (
                  <li key={i} className="text-[13.5px] leading-relaxed">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <Badge tone={KIND[s.kind][1]}>{KIND[s.kind][0]}</Badge>
                      <span className="text-[11px] text-subtle">pouzdanost: {s.confidence}</span>
                    </div>
                    {s.text}
                    {s.sourceIds.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {s.sourceIds.map((id) => {
                          const src = sources.find((x) => x.id === id);
                          return src ? (
                            <a key={id} href={src.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-line-strong px-1.5 py-0.5 text-[11px] text-muted hover:text-lime">
                              {new URL(src.url).hostname}{new URL(src.url).pathname.length > 1 ? new URL(src.url).pathname.slice(0, 28) : ""} <ExternalLink className="size-2.5" />
                            </a>
                          ) : (
                            <span key={id} className="text-[11px] text-fail">nepoznat izvor {id.slice(0, 6)}</span>
                          );
                        })}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ───────── Assets ───────── */

export function AssetUploader({ brandId, products, onDone, defaultKind = "packshot", productId }: { brandId: string; products: Product[]; onDone: () => void; defaultKind?: string; productId?: string }) {
  const [kind, setKind] = useState(defaultKind);
  const [pid, setPid] = useState(productId ?? "");
  const [official, setOfficial] = useState(true);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Vrsta" className="w-36">
        <Select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="logo">Logo</option>
          <option value="packshot">Packshot</option>
          <option value="photo">Fotografija</option>
          <option value="reference">Vizualna referenca</option>
          <option value="document">Dokument (PDF/TXT)</option>
        </Select>
      </Field>
      {!productId && (
        <Field label="Proizvod" className="w-52">
          <Select value={pid} onChange={(e) => setPid(e.target.value)}>
            <option value="">—</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      )}
      <label className="mb-2.5 flex items-center gap-2 text-[13px] text-muted">
        <input type="checkbox" checked={official} onChange={(e) => setOfficial(e.target.checked)} className="accent-lime" /> Službeni asset brenda
      </label>
      <label className={cx("focus-ring inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-raised px-4 text-sm hover:border-subtle", busy && "opacity-50")}>
        <Upload className="size-4" /> {busy ? "Učitavam…" : "Učitaj datoteke"}
        <input
          type="file"
          multiple
          hidden
          accept="image/png,image/jpeg,image/webp,image/svg+xml,application/pdf,text/plain,text/markdown"
          disabled={busy}
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? []);
            if (!files.length) return;
            setBusy(true);
            try {
              const fd = new FormData();
              files.forEach((f) => fd.append("file", f));
              fd.append("kind", kind);
              if (pid || productId) fd.append("productId", productId ?? pid);
              fd.append("official", String(official));
              await api(`/api/brands/${brandId}/assets`, { method: "POST", body: fd });
              toast(`${files.length} datoteka učitano`);
              onDone();
            } catch (err) {
              toast((err as Error).message, "err");
            } finally {
              setBusy(false);
              e.target.value = "";
            }
          }}
        />
      </label>
    </div>
  );
}

export function AssetGrid({ assets, products, onChange }: { assets: AssetView[]; products: Product[]; onChange: () => void }) {
  if (!assets.length) return <div className="text-sm text-muted">Nema učitanih asseta.</div>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {assets.map((a) => (
        <div key={a.id} className="overflow-hidden rounded-lg border border-line bg-ink/50">
          <div className="grid aspect-square place-items-center bg-[#f1f2ee] p-2">
            {a.mimeType.startsWith("image/") && a.mimeType !== "image/svg+xml" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/assets/${a.id}`} alt={a.fileName} className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-black/60">{a.mimeType}</span>
            )}
          </div>
          <div className="space-y-1 p-2.5">
            <div className="truncate text-[12px]" title={a.fileName}>{a.fileName}</div>
            <div className="flex flex-wrap gap-1">
              <Badge>{a.kind}</Badge>
              {a.official ? <Badge tone="pass">Službeno</Badge> : <Badge tone="review">Nije službeno</Badge>}
            </div>
            <div className="truncate text-[11px] text-subtle">{products.find((p) => p.id === a.productId)?.name ?? "bez proizvoda"} · {a.width ?? "?"}×{a.height ?? "?"}</div>
            {a.notes && <div className="line-clamp-3 text-[11px] text-subtle" title={a.notes}>{a.notes}</div>}
            <div className="flex gap-1 pt-1">
              <Button size="sm" variant="ghost" className="h-7 px-2 text-[11.5px]" onClick={async () => { await api(`/api/assets/${a.id}`, { method: "PATCH", json: { official: !a.official } }); onChange(); }}>
                {a.official ? "Označi neslužbenim" : "Označi službenim"}
              </Button>
              <Button size="sm" variant="ghost" className="h-7 px-2" aria-label="Obriši" onClick={async () => { if (confirm("Obrisati asset?")) { await api(`/api/assets/${a.id}`, { method: "DELETE" }); onChange(); } }}>
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ───────── Product ───────── */

export function ProductCard({ product, assets, sources, onChange }: { product: Product; assets: AssetView[]; sources: Source[]; onChange: () => void }) {
  const [showFacts, setShowFacts] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);
  const toast = useToast();
  const packshots = assets.filter((a) => a.productId === product.id && a.kind === "packshot");
  const src = sources.find((s) => s.id === product.sourceIds[0]);
  return (
    <Card>
      <CardHeader
        eyebrow={product.researchStatus === "researched" ? "Istraženo · službeni izvor" : product.researchStatus}
        title={product.name}
        subtitle={
          <>
            {product.url ? <a className="hover:text-lime" href={product.url} target="_blank" rel="noopener noreferrer">{product.url}</a> : "Nema URL-a službene stranice"}
            {product.researchedAt && <> · {new Date(product.researchedAt).toLocaleString("hr-HR")}</>}
          </>
        }
        actions={
          <>
            {product.url && (
              <Button size="sm" loading={importing === "research"} icon={<RefreshCw className="size-3.5" />} onClick={async () => {
                setImporting("research");
                try {
                  const r = await api<{ status: string; warnings: string[] }>(`/api/products/${product.id}/research`, { method: "POST" });
                  toast(`Istraživanje: ${r.status}${r.warnings.length ? ` · ${r.warnings.length} upozorenja` : ""}`, r.status === "researched" ? "ok" : "err");
                  onChange();
                } catch (e) { toast((e as Error).message, "err"); } finally { setImporting(null); }
              }}>Istraži službenu stranicu</Button>
            )}
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={async () => { if (confirm("Ukloniti proizvod?")) { await api(`/api/products/${product.id}`, { method: "DELETE" }); onChange(); } }}>Ukloni</Button>
          </>
        }
      />
      <div className="space-y-5 p-5">
        {product.conflicts.length > 0 && (
          <Notice tone="warn">
            <div className="mb-1 font-semibold">Konflikt podataka u službenim izvorima — ne navoditi u objavi</div>
            {product.conflicts.map((c) => (
              <div key={c.key} className="mt-1">
                <b>{c.label}:</b> {c.values.map((v) => `${v.value} (${v.locator})`).join(" · ")}
              </div>
            ))}
          </Notice>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Varijanta (SKU)" hint="Nutritivni podaci vrijede za varijantu navedenu u opsegu ispod.">
            <Select
              value={product.selectedVariantSku}
              onChange={async (e) => { await api(`/api/products/${product.id}`, { method: "PATCH", json: { selectedVariantSku: e.target.value } }); onChange(); }}
            >
              <option value="">— odaberi —</option>
              {product.variants.map((v) => <option key={v.sku} value={v.sku}>{v.name.replace(/^.*?–\s*/, "")} · SKU {v.sku}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <Info k="SKU / EAN" v={`${product.selectedVariantSku || product.sku || "—"} / ${product.ean || "—"}`} />
            <Info k="Veličina doze" v={product.servingSize || "—"} />
            <Info k="Cijena" v={product.price ? `${product.price.amount.toFixed(2)} ${product.price.currency}` : "nije provjerena"} sub={product.price ? `provjereno ${new Date(product.price.checkedAt).toLocaleString("hr-HR")} — potvrditi na dan objave` : undefined} />
            <Info k="Izvor" v={src ? new URL(src.url).hostname : "—"} sub={src?.fetchedAt ? `dohvaćeno ${new Date(src.fetchedAt).toLocaleDateString("hr-HR")}` : undefined} />
          </div>
        </div>
        {product.usage && <Info k="Upotreba (službeno)" v={product.usage} />}
        {product.composition && <Info k="Sastav (službeno)" v={product.composition} />}
        {product.nutrition.length > 0 && (
          <div>
            <div className="mb-1.5 text-[12px] font-medium text-muted">Nutritivne vrijednosti</div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-[12.5px]">
                <thead className="bg-raised text-muted">
                  <tr><th className="px-3 py-2 font-medium">Nutrijent</th><th className="px-3 py-2 font-medium">100 g</th><th className="px-3 py-2 font-medium">Porcija</th><th className="px-3 py-2 font-medium">Dnevna doza</th><th className="px-3 py-2 font-medium">RDI</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {product.nutrition.map((n) => (
                    <tr key={n.nutrient}><td className="px-3 py-1.5">{n.nutrient}</td><td className="px-3 py-1.5">{n.per100g || "–"}</td><td className="px-3 py-1.5">{n.perServing || "–"}</td><td className="px-3 py-1.5">{n.perDailyDose || "–"}</td><td className="px-3 py-1.5 text-muted">{n.rdi || "–"}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-1.5 text-[11.5px] text-subtle">{product.nutritionScope}</div>
          </div>
        )}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[12px] font-medium text-muted">Službeni packshot (zaseban sloj, nikad generiran)</div>
          </div>
          {packshots.length ? (
            <div className="flex flex-wrap gap-3">
              {packshots.map((a) => (
                <div key={a.id} className="w-36 overflow-hidden rounded-lg border border-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/assets/${a.id}`} alt={a.fileName} className="aspect-square w-full bg-[#f1f2ee] object-contain p-2" />
                  <div className="p-1.5 text-[11px]">{a.official ? <Badge tone="pass">Službeno</Badge> : <Badge tone="review">Nije službeno</Badge>}</div>
                </div>
              ))}
            </div>
          ) : (
            <Notice tone="warn">Nema službenog packshota. Odaberi sliku iz službene galerije ispod ili učitaj packshot koji je dostavio brend.</Notice>
          )}
          {product.officialImageUrls.length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 text-[11.5px] text-subtle">Slike iz strukturiranih podataka službene stranice — provjeri da odgovaraju odabranoj varijanti prije uvoza:</div>
              <div className="flex flex-wrap gap-2">
                {product.officialImageUrls.slice(0, 8).map((u) => (
                  <button
                    key={u}
                    disabled={Boolean(importing)}
                    onClick={async () => {
                      setImporting(u);
                      try { await api(`/api/products/${product.id}/import-image`, { method: "POST", json: { url: u } }); toast("Packshot uvezen"); onChange(); } catch (e) { toast((e as Error).message, "err"); } finally { setImporting(null); }
                    }}
                    className="group relative size-20 overflow-hidden rounded-lg border border-line-strong bg-white hover:border-lime"
                    title={`Uvezi kao packshot: ${u}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={u} alt="" referrerPolicy="no-referrer" className="size-full object-contain" />
                    <span className="absolute inset-0 grid place-items-center bg-ink/70 text-[10.5px] text-lime opacity-0 group-hover:opacity-100">{importing === u ? "…" : <ImagePlus className="size-4" />}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3">
            <AssetUploader brandId={product.brandId} products={[product]} productId={product.id} onDone={onChange} />
          </div>
        </div>
        <div>
          <button className="text-[12.5px] text-muted hover:text-lime" onClick={() => setShowFacts(!showFacts)}>
            {showFacts ? "Sakrij" : "Prikaži"} sve izvučene činjenice ({product.facts.length})
          </button>
          {showFacts && (
            <div className="mt-2 max-h-80 overflow-auto rounded-lg border border-line">
              {product.facts.map((f, i) => (
                <div key={i} className="grid gap-1 border-b border-line px-3 py-1.5 text-[12px] last:border-0 md:grid-cols-[220px_1fr]">
                  <span className="text-muted">{f.label}</span>
                  <span>{f.value} <span className="text-subtle">· {f.locator}</span></span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function Info({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div>
      <div className="text-[11.5px] text-subtle">{k}</div>
      <div className="text-[13px] leading-relaxed">{v}</div>
      {sub && <div className="text-[11px] text-subtle">{sub}</div>}
    </div>
  );
}

export function AddProductForm({ brandId, onDone }: { brandId: string; onDone: () => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <form
      className="flex flex-col gap-2 md:flex-row md:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api(`/api/brands/${brandId}/products`, { method: "POST", json: { name, url } });
          setName("");
          setUrl("");
          toast("Proizvod dodan — pokreni Product research za ekstrakciju podataka");
          onDone();
        } catch (err) {
          toast((err as Error).message, "err");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Naziv proizvoda" className="md:w-64"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="URL službene stranice proizvoda" className="flex-1"><Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></Field>
      <Button type="submit" loading={busy}>Dodaj proizvod</Button>
    </form>
  );
}
