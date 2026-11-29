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
    <div className="ambient min-h-screen"><div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
      <PageHeader
        eyebrow="Brand onboarding"
        title="Brendovi"
        subtitle="Profil brenda, službeni asseti, proizvodi i izvori. Arhitektura je višebrendovska — GymBeam je samo demo klijent."
        actions={
          <Link href="/brands/new" className="focus-ring inline-flex h-10 items-center gap-2 rounded-lg bg-lime px-4 text-sm font-medium text-on-accent hover:bg-lime-hover">
            <Plus className="size-4" /> Novi brend
          </Link>
        }
      />
      {brands.length === 0 ? (
        <Link href="/brands/new" className="card-hover block rounded-2xl border border-dashed border-line-strong p-10 text-center text-muted">
          <Plus className="mx-auto mb-2 size-6 text-lime" />
          Još nema brendova. Upiši web-stranicu i AI će popuniti profil.
        </Link>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {brands.map((b) => {
            const c = counts.find((x) => x.id === b.id)!;
            return (
              <Link key={b.id} href={`/brands/${b.id}`} className="card-hover group relative overflow-hidden rounded-2xl border border-line bg-panel">
                <div className="h-16" style={{ background: `linear-gradient(120deg, ${b.palette.background}, ${b.palette.surface} 55%, ${b.palette.accent})` }} />
                <div className="px-5 pb-5">
                  <div className="-mt-7 mb-3 grid size-14 place-items-center rounded-2xl border-4 border-panel font-display text-xl font-bold shadow-lg" style={{ background: b.palette.accent, color: b.palette.background }}>
                    {b.name.trim().charAt(0).toUpperCase()}
                  </div>
                  <div className="flex items-start justify-between gap-2 pr-8">
                    <div className="font-display text-lg font-semibold leading-tight">{b.name}</div>
                    {b.isDemo && <span className="rounded border border-info/25 bg-info/10 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase text-info">Demo</span>}
                  </div>
                  <div className="mt-0.5 truncate text-[13px] text-muted">{[b.instagramHandle, b.website].filter(Boolean).join(" · ") || "—"}</div>
                  <div className="mt-3 flex gap-1">
                    {[b.palette.background, b.palette.surface, b.palette.accent, b.palette.text].map((c, i) => (
                      <span key={i} title={c} className="size-4 rounded-full ring-1 ring-line-strong" style={{ background: c }} />
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5 text-[11.5px]">
                    <span className="rounded-full bg-lime/10 px-2 py-0.5 text-lime">{c.campaigns} kampanja</span>
                    <span className="rounded-full bg-info/10 px-2 py-0.5 text-info">{c.products} proizvoda</span>
                    <span className="rounded-full bg-raised px-2 py-0.5 text-muted">{c.assets} asseta</span>
                    <span className={`rounded-full px-2 py-0.5 ${b.intelligence ? "bg-pass/10 text-pass" : "bg-review/10 text-review"}`}>{b.intelligence ? "AI analiza ✓" : "Bez analize"}</span>
                  </div>
                </div>
                <div className="absolute right-3 top-3">
                  <BrandActions id={b.id} name={b.name} campaigns={c.campaigns} products={c.products} assets={c.assets} />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div></div>
  );
}
