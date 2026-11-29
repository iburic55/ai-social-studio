"use client";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Brand, BrandAsset, Campaign, Product, Source } from "@/lib/domain/schemas";
import { BrandForm } from "@/components/brand-form";
import { BrandActions } from "@/components/entity-actions";
import { AddProductForm, AssetGrid, AssetUploader, IntelligenceView, ProductCard, SourcesCard } from "@/components/brand-parts";
import { ProductDiscovery } from "@/components/product-discovery";
import { PageHeader } from "@/components/page";
import { api, Button, Card, CardHeader, Field, Input, Notice, cx, useToast } from "@/components/ui";

type Data = { brand: Brand; products: Product[]; assets: Omit<BrandAsset, "storagePath">[]; sources: Source[]; campaigns: Campaign[] };
const TABS = ["Profil", "Asseti", "Proizvodi", "Izvori", "Brand intelligence"] as const;

export default function BrandPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Profil");
  const [error, setError] = useState("");
  const toast = useToast();
  const load = useCallback(() => api<Data>(`/api/brands/${id}`).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);
  if (error) return <div className="p-10"><Notice tone="danger">{error}</Notice></div>;
  if (!data) return <div className="mx-auto max-w-6xl space-y-4 px-5 py-10 lg:px-10"><div className="skeleton h-10 w-80 rounded-lg" /><div className="skeleton h-96 rounded-xl" /></div>;
  const { brand } = data;
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
      <PageHeader
        eyebrow={brand.isDemo ? "Brand onboarding · demo klijent" : "Brand onboarding"}
        title={brand.name}
        subtitle={[brand.instagramHandle, brand.website].filter(Boolean).join(" · ")}
        actions={
          <Link href={`/campaigns/new?brand=${brand.id}`} className="focus-ring inline-flex h-10 items-center rounded-lg bg-lime px-4 text-sm font-medium text-on-accent hover:bg-lime-hover">
            Nova kampanja za brend
          </Link>
        }
      />
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cx("-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm", tab === t ? "border-lime text-fg" : "border-transparent text-muted hover:text-fg")}>
            {t}
            {t === "Proizvodi" && <span className="ml-1.5 text-subtle">{data.products.length}</span>}
            {t === "Asseti" && <span className="ml-1.5 text-subtle">{data.assets.length}</span>}
            {t === "Izvori" && <span className="ml-1.5 text-subtle">{data.sources.length}</span>}
          </button>
        ))}
      </div>

      {tab === "Profil" && (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <Card className="p-6">
            <BrandForm
              key={brand.updatedAt}
              initial={brand}
              onSubmit={async (v) => {
                try {
                  await api(`/api/brands/${id}`, { method: "PATCH", json: v });
                  toast("Profil spremljen");
                  load();
                } catch (e) {
                  toast((e as Error).message, "err");
                }
              }}
            />
          </Card>
          <div className="space-y-5">
            <PaletteCard brand={brand} onSaved={load} />
            <BrandActions variant="danger-zone" id={brand.id} name={brand.name} campaigns={data.campaigns.length} products={data.products.length} assets={data.assets.length} />
          </div>
        </div>
      )}
      {tab === "Asseti" && (
        <Card>
          <CardHeader eyebrow="Brand assets" title="Logo, packshotovi, fotografije, dokumenti" subtitle="Datoteke se provjeravaju na poslužitelju (stvarni format i dimenzije, najviše 15 MB). Samo službeni packshotovi smiju se koristiti u vizualima." />
          <div className="space-y-5 p-5">
            <AssetUploader brandId={id} products={data.products} onDone={load} />
            <AssetGrid assets={data.assets} products={data.products} onChange={load} />
          </div>
        </Card>
      )}
      {tab === "Proizvodi" && (
        <div className="space-y-4">
          <ProductDiscovery brandId={id} website={brand.website} onAdded={load} />
          <Card className="p-5">
            <AddProductForm brandId={id} onDone={load} />
          </Card>
          {data.products.map((p) => <ProductCard key={p.id} product={p} assets={data.assets} sources={data.sources} onChange={load} />)}
        </div>
      )}
      {tab === "Izvori" && <SourcesCard brandId={id} sources={data.sources} onChange={load} />}
      {tab === "Brand intelligence" && (
        <Card className="p-5">
          <IntelligenceView intel={brand.intelligence} sources={data.sources} />
        </Card>
      )}
    </div>
  );
}

function PaletteCard({ brand, onSaved }: { brand: Brand; onSaved: () => void }) {
  const [p, setP] = useState(brand.palette);
  const toast = useToast();
  const keys = [["background", "Pozadina"], ["surface", "Površina"], ["accent", "Akcent"], ["text", "Tekst"], ["muted", "Sekundarni tekst"]] as const;
  return (
    <Card className="h-fit">
      <CardHeader title="Kampanjska paleta" subtitle="Koristi se u kreativnom studiju. Označi kao potvrđenu samo ako je izvor brand book." />
      <div className="space-y-3 p-5">
        {keys.map(([k, label]) => (
          <Field key={k} label={label}>
            <div className="flex gap-2">
              <input type="color" value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} className="h-10 w-12 cursor-pointer rounded-lg border border-line-strong bg-ink" />
              <Input value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} />
            </div>
          </Field>
        ))}
        <label className="flex items-start gap-2 text-[13px] text-muted">
          <input type="checkbox" className="mt-0.5 accent-lime" checked={p.confirmedBySource} onChange={(e) => setP({ ...p, confirmedBySource: e.target.checked })} />
          Paleta je potvrđena službenim brand bookom
        </label>
        <Button className="w-full" onClick={async () => { try { await api(`/api/brands/${brand.id}`, { method: "PATCH", json: { palette: p } }); toast("Paleta spremljena"); onSaved(); } catch (e) { toast((e as Error).message, "err"); } }}>
          Spremi paletu
        </Button>
      </div>
    </Card>
  );
}
