import "server-only";
import type { AppContext } from "@/lib/context";
import type { Product } from "@/lib/domain/schemas";
import { researchProductFromHtml, researchProductFromPlainHtml } from "@/lib/research/product";
import { safeFetch } from "@/lib/sources/fetcher";
import { serverEnv } from "@/lib/util/env";
import { newId, nowIso } from "@/lib/util/ids";
import { excerptFromHtml } from "./sources";

export type ProductResearchResult = { productId: string; status: "manual" | "cached" | "failed" | "no_structured_data" | "researched"; facts: number; conflicts: number; warnings: string[] };

/** Deterministic research of one product from its official page. Never invents values. */
export async function researchProduct(ctx: AppContext, p: Product, force = false): Promise<ProductResearchResult> {
  const warnings: string[] = [];
  if (!p.url) {
    await ctx.repo.update("products", p.id, { researchStatus: "manual", updatedAt: nowIso() });
    return { productId: p.id, status: "manual", facts: p.facts.length, conflicts: 0, warnings: [`"${p.name}": nema URL-a službene stranice — podaci se unose ručno i ostaju neprovjereni.`] };
  }
  if (!force && p.researchStatus === "researched" && p.researchedAt && Date.now() - Date.parse(p.researchedAt) < 6 * 3600_000) {
    return { productId: p.id, status: "cached", facts: p.facts.length, conflicts: p.conflicts.length, warnings };
  }
  const env = serverEnv();
  const all = await ctx.repo.list("sources", { brandId: p.brandId });
  let source = all.find((s) => s.url === p.url);
  if (!source) {
    source = await ctx.repo.insert("sources", {
      id: newId(), brandId: p.brandId, campaignId: null, url: p.url, title: p.name, kind: "product_page", fetchStatus: "not_fetched",
      httpStatus: null, fetchedAt: null, contentHash: "", excerpt: "", error: "", verification: "needs_review", createdAt: nowIso(),
    });
  }
  const res = await safeFetch(p.url, { userAgent: env.fetchUserAgent, timeoutMs: env.fetchTimeoutMs, allowPrivate: env.allowPrivateFetch });
  if (!res.ok) {
    await ctx.repo.update("sources", source.id, { fetchStatus: res.reason === "blocked" ? "blocked" : "unavailable", httpStatus: res.status, fetchedAt: res.fetchedAt, error: res.error });
    await ctx.repo.update("products", p.id, { researchStatus: "failed", updatedAt: nowIso() });
    return { productId: p.id, status: "failed", facts: p.facts.length, conflicts: p.conflicts.length, warnings: [`"${p.name}": stranica nije dostupna (${res.error}). Postojeći podaci nisu mijenjani.`] };
  }
  const html = res.body.toString("utf8");
  const ex = excerptFromHtml(html);
  await ctx.repo.update("sources", source.id, { fetchStatus: "fetched", httpStatus: res.status, fetchedAt: res.fetchedAt, title: ex.title, excerpt: ex.excerpt, error: "", verification: "verified" });
  // JSON-LD first (strongest), then plain-HTML fallback (Open Graph, nutrition table, ingredients)
  const r = researchProductFromHtml(html, source.id, res.fetchedAt, p.selectedVariantSku || undefined) ?? researchProductFromPlainHtml(html, source.id, res.fetchedAt);
  if (!r) {
    await ctx.repo.update("products", p.id, { researchStatus: "failed", updatedAt: nowIso(), sourceIds: [...new Set([...p.sourceIds, source.id])] });
    return { productId: p.id, status: "no_structured_data", facts: 0, conflicts: 0, warnings: [`"${p.name}": na stranici nisu pronađeni podaci o proizvodu (ni JSON-LD ni naziv sa slikom). Je li to stranica proizvoda? Podaci se ne izmišljaju — upiši URL stranice proizvoda ili ih unesi ručno uz izvor.`] };
  }
  r.warnings.forEach((w) => warnings.push(`"${p.name}": ${w}`));
  r.conflicts.forEach((c) => warnings.push(`"${p.name}": konflikt podataka — ${c.label}: ${c.values.map((v) => v.value).join(" / ")}`));
  const { faq: _faq, warnings: _w, ...fields } = r;
  await ctx.repo.update("products", p.id, { ...fields, researchStatus: "researched", researchedAt: res.fetchedAt, sourceIds: [...new Set([...p.sourceIds, source.id])], updatedAt: nowIso() });
  const assets = await ctx.repo.list("brand_assets", { brandId: p.brandId });
  if (!assets.some((a) => a.productId === p.id && a.kind === "packshot" && a.official)) warnings.push(`"${p.name}": nema službenog packshota. Odaberi službenu sliku koja odgovara varijanti.`);
  return { productId: p.id, status: "researched", facts: r.facts.length, conflicts: r.conflicts.length, warnings };
}
