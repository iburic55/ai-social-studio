import Link from "next/link";
import { Plus } from "lucide-react";
import { requireContext } from "@/lib/context";
import { listBrands } from "@/lib/services/domain";
import { PageHeader } from "@/components/page";
import { BrandActions } from "@/components/entity-actions";

export const metadata = { title: "Brendovi" };

export default async function BrandsPage() {
  const ctx = await requireContext();
  const brands = await listBrands(ctx);
  const counts = await Promise.all(brands.map(async (b) => ({ id: b.id, products: (await ctx.repo.list("products", { brandId: b.id })).length, assets: (await ctx.repo.list("brand_assets", { brandId: b.id })).length, campaigns: (await ctx.repo.list("campaigns", { brandId: b.id })).length })));
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
      <PageHeader
        eyebrow="Brand onboarding"
        title="Brendovi"
        subtitle="Profil brenda, službeni asseti, proizvodi i izvori. Arhitektura je višebrendovska — GymBeam je samo demo klijent."
        actions={
          <Link href="/brands/new" className="focus-ring inline-flex h-10 items-center gap-2 rounded-lg bg-lime px-4 text-sm font-medium text-ink hover:bg-[#d4fb55]">
            <Plus className="size-4" /> Novi brend
          </Link>
        }
      />
      {brands.length === 0 ? (
        <p className="text-sm text-muted">Još nema brendova.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {brands.map((b) => {
            const c = counts.find((x) => x.id === b.id)!;
            return (
              <Link key={b.id} href={`/brands/${b.id}`} className="group relative rounded-xl border border-line bg-panel p-5 hover:border-line-strong hover:bg-raised">
                <div className="flex items-start justify-between gap-2 pr-10">
                  <div className="font-display text-lg font-semibold">{b.name}</div>
                  {b.isDemo && <span className="rounded border border-info/25 bg-info/10 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase text-info">Demo</span>}
                </div>
                <div className="mt-1 text-[13px] text-muted">{[b.instagramHandle, b.website].filter(Boolean).join(" · ") || "—"}</div>
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
                  <span>{c.campaigns} kampanja</span>
                  <span>{c.products} proizvoda</span>
                  <span>{c.assets} asseta</span>
                  <span>{b.intelligence ? "Intelligence ✓" : "Bez analize"}</span>
                </div>
                <div className="absolute right-3 top-3">
                  <BrandActions id={b.id} name={b.name} campaigns={c.campaigns} products={c.products} assets={c.assets} />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
