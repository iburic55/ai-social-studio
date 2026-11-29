import "server-only";
import type { AppContext } from "@/lib/context";
import { safeFetch, validateUrl } from "@/lib/sources/fetcher";
import { clean, extractMeta, extractProducts } from "@/lib/sources/extract";
import { serverEnv } from "@/lib/util/env";
import { AppError } from "@/lib/util/errors";
import { getBrandOwned } from "./bundle";

/**
 * "Pronađi proizvode na stranici": finds the product pages of a brand's own website so the user can
 * pick them instead of typing URLs. Deterministic, no AI. Strategies, in order:
 *   1. Shopify catalogue (/products.json)
 *   2. sitemap.xml (product sitemaps of WooCommerce, Magento, Shopify, …)
 *   3. crawl: homepage → listing pages (proizvodi / shop / kategorije …) → their deeper links
 * Each candidate is opened and kept only if it looks like ONE product: JSON-LD Product, og:type product,
 * or a page with an official image and title that is not itself a listing of deeper pages.
 */

export type DiscoveredProduct = {
  url: string;
  name: string;
  image: string;
  description: string;
  price: string;
  structured: boolean;
  category: string;
  alreadyAdded: boolean;
};

const PRODUCTISH = /(proizvod|products?|shop|webshop|trgovina|katalog|kategorij|collections?|asortiman|ponuda|artikl|item)/i;
/** service businesses (photographers, salons, agencies…) list offers instead of products */
const SERVICEISH = /(usluge|usluga|services?|paketi|paket|packages?|cjenik|pricing|prices|cijene|tretmani|treatments|menu|jelovnik|offer)/i;
const SKIP = /(kosarica|košarica|cart|checkout|login|prijava|registracija|register|zaporku|password|account|racun|račun|wishlist|kontakt|contact|blog|novosti|aktualno|gdje-kupiti|o-nama|about|uvjeti|privatnost|privacy|cookies|kolacici|politika|faq|search|pretraga|\?|#)/i;
const ASSET = /\.(png|jpe?g|webp|gif|svg|pdf|zip|css|js|xml|ico|mp4)(\?|$)/i;

const segs = (u: URL) => u.pathname.split("/").filter(Boolean);
/** images that point at a developer machine (localhost) are useless to everyone else */
const publicUrl = (x: string | undefined) => (x && !/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(x) ? x : "");

function linksOf(html: string, base: URL): URL[] {
  const out = new Map<string, URL>();
  for (const m of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1], base);
      if (u.host !== base.host || ASSET.test(u.pathname)) continue;
      u.hash = "";
      out.set(u.href, u);
    } catch {
      /* ignore */
    }
  }
  return [...out.values()];
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

export async function discoverProducts(ctx: AppContext, brandId: string, opts: { url?: string; limit?: number; q?: string } = {}) {
  const brand = await getBrandOwned(ctx, brandId);
  const start = validateUrl(opts.url || brand.website);
  if (!start) throw new AppError("Brend nema ispravnu web-stranicu. Upiši je u profil brenda ili u polje za pretragu.", 422);
  const env = serverEnv();
  const limit = Math.min(Math.max(opts.limit ?? 30, 5), 60);
  const get = (u: string, accept?: string) => safeFetch(u, { userAgent: env.fetchUserAgent, timeoutMs: Math.min(env.fetchTimeoutMs, 12_000), allowPrivate: env.allowPrivateFetch, accept });
  const existing = new Set((await ctx.repo.list("products", { brandId })).map((p) => p.url.replace(/\/$/, "")));
  const mark = (p: Omit<DiscoveredProduct, "alreadyAdded">): DiscoveredProduct => ({ ...p, alreadyAdded: existing.has(p.url.replace(/\/$/, "")) });
  const origin = start.origin;
  const steps: string[] = [];

  // 1 — Shopify
  const shop = await get(`${origin}/products.json?limit=${limit}`, "application/json");
  if (shop.ok && /json/i.test(shop.contentType) && !opts.q) {
    try {
      const j = JSON.parse(shop.body.toString("utf8")) as { products?: { title: string; handle: string; body_html?: string; product_type?: string; images?: { src: string }[]; variants?: { price?: string }[] }[] };
      if (j.products?.length) {
        steps.push(`Shopify katalog: ${j.products.length} proizvoda`);
        return {
          method: "shopify",
          steps,
          scanned: j.products.length,
          products: j.products.slice(0, limit).map((p) => mark({ url: `${origin}/products/${p.handle}`, name: p.title, image: p.images?.[0]?.src ?? "", description: clean(p.body_html ?? "").slice(0, 220), price: p.variants?.[0]?.price ? `${p.variants[0].price} €` : "", structured: true, category: p.product_type ?? "" })),
        };
      }
    } catch {
      /* not Shopify */
    }
  }

  // 2 — sitemap
  const candidates = new Map<string, URL>();
  const sm = await get(`${origin}/sitemap.xml`, "application/xml,text/xml");
  if (sm.ok && /<(urlset|sitemapindex)/i.test(sm.body.toString("utf8").slice(0, 2000))) {
    let xml = sm.body.toString("utf8");
    const children = [...xml.matchAll(/<sitemap>\s*<loc>([^<]+)<\/loc>/gi)].map((m) => m[1].trim());
    const productMaps = children.filter((c) => /product|proizvod/i.test(c)).slice(0, 3);
    for (const c of productMaps.length ? productMaps : children.slice(0, 2)) {
      const r = await get(c, "application/xml,text/xml");
      if (r.ok) xml += r.body.toString("utf8");
    }
    for (const m of xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>/gi)) {
      const u = validateUrl(m[1].trim());
      if (u && u.host === start.host && !SKIP.test(u.pathname) && !ASSET.test(u.pathname) && (productMaps.length || PRODUCTISH.test(u.pathname))) candidates.set(u.href, u);
    }
    if (candidates.size) steps.push(`sitemap.xml: ${candidates.size} kandidata`);
  }

  // 3 — crawl listing pages
  let serviceLinks: URL[] = [];
  if (candidates.size < 5) {
    const home = await get(start.href);
    if (!home.ok) throw new AppError(`Web-stranica nije dostupna (${home.error}).`, 502);
    const homeLinks = linksOf(home.body.toString("utf8"), start);
    serviceLinks = homeLinks.filter((u) => SERVICEISH.test(u.pathname) && !SKIP.test(u.pathname + u.search) && segs(u).length <= 2).slice(0, 6);
    const listings = homeLinks.filter((u) => PRODUCTISH.test(u.pathname) && !SKIP.test(u.pathname + u.search) && segs(u).length <= 3).slice(0, 8);
    steps.push(`naslovnica: ${homeLinks.length} poveznica, ${listings.length} stranica s popisom proizvoda`);
    const pages = await pool(listings, 4, async (l) => ({ l, r: await get(l.href) }));
    for (const { l, r } of pages) {
      if (!r.ok) continue;
      for (const u of linksOf(r.body.toString("utf8"), l)) {
        if (SKIP.test(u.pathname + u.search)) continue;
        // deeper than the listing it came from, inside a product-ish path
        if (segs(u).length > segs(l).length && (PRODUCTISH.test(u.pathname) || u.pathname.startsWith(l.pathname))) candidates.set(u.href, u);
      }
    }
    for (const u of homeLinks) if (PRODUCTISH.test(u.pathname) && segs(u).length >= 3 && !SKIP.test(u.pathname)) candidates.set(u.href, u);
  }

  // optional search: keep URLs whose slug contains every query word (diacritics-insensitive)
  const fold = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");
  const words = fold(opts.q ?? "").split(/\s+/).filter((w) => w.length > 1);
  if (words.length) {
    for (const [k, u] of candidates) if (!words.every((w) => fold(decodeURIComponent(u.pathname)).includes(w))) candidates.delete(k);
    steps.push(`filtar „${opts.q}”: ${candidates.size} kandidata`);
  }
  // verify candidates: keep single-product pages, drop listings
  const list = [...candidates.values()].sort((a, b) => segs(b).length - segs(a).length).slice(0, limit * 2);
  const all = new Set(list.map((u) => u.href));
  const checked = await pool(list, 5, async (u): Promise<DiscoveredProduct | null> => {
    const r = await get(u.href);
    if (!r.ok || !/html/i.test(r.contentType)) return null;
    const html = r.body.toString("utf8");
    const ld = extractProducts(html)[0];
    const meta = extractMeta(html);
    const ogType = html.match(/<meta[^>]+property=["']og:type["'][^>]*content=["']([^"']+)/i)?.[1] ?? "";
    // a listing links to several deeper pages under its own path
    const children = linksOf(html, u).filter((c) => c.pathname.startsWith(u.pathname) && segs(c).length > segs(u).length).length;
    const looksProduct = Boolean(ld) || /product/i.test(ogType) || (Boolean(meta.ogImage) && children < 3 && /<h1/i.test(html));
    if (!looksProduct) return null;
    // drop the shop/brand name that titles often append ("Malina džem | Dida Boža - Dida Boža")
    const brandName = brand.name.toLowerCase();
    const name = (ld?.name || meta.ogTitle || meta.title)
      .split(/\s+[|–—-]\s+/)
      .filter((part, i) => i === 0 || !part.toLowerCase().includes(brandName))
      .join(" | ")
      .replace(/\s+/g, " ")
      .trim();
    if (!name) return null;
    const offer = ld?.offers?.[0];
    const priceHtml = clean(html.match(/<[a-z]+[^>]+(?:class|id)=["'][^"']*(?:price|cijena)[^"']*["'][^>]*>([\s\S]{0,120}?)</i)?.[1] ?? "").match(/\d{1,5}[.,]\d{2}\s*(€|EUR|kn)/i)?.[0] ?? "";
    return mark({
      url: u.href,
      name,
      image: publicUrl(ld?.images?.[0] || meta.ogImage),
      description: (ld?.description || meta.description || meta.ogDescription).slice(0, 220),
      price: offer?.price != null ? `${offer.price} ${offer.currency === "EUR" ? "€" : offer.currency}` : priceHtml,
      structured: Boolean(ld),
      category: segs(u).length > 1 ? decodeURIComponent(segs(u)[segs(u).length - 2]).replace(/[-_]/g, " ") : "",
    });
  });
  const products = checked.filter((p): p is DiscoveredProduct => Boolean(p)).slice(0, limit);
  steps.push(`provjereno ${list.length} stranica → ${products.length} proizvoda`);

  // service businesses: no product pages, but pages that describe the offer (usluge / paketi / cjenik)
  if (!products.length && serviceLinks.length && !words.length) {
    const offers = await pool(serviceLinks, 4, async (u): Promise<DiscoveredProduct | null> => {
      const r = await get(u.href);
      if (!r.ok || !/html/i.test(r.contentType)) return null;
      const html = r.body.toString("utf8");
      const meta = extractMeta(html);
      const h1 = clean(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
      const name = (h1 || meta.ogTitle || meta.title).split(/\s+[|–—]\s+/)[0].trim();
      if (!name) return null;
      return mark({ url: u.href, name, image: publicUrl(meta.ogImage), description: (meta.description || meta.ogDescription).slice(0, 220), price: "", structured: false, category: "usluga" });
    });
    const found = offers.filter((p): p is DiscoveredProduct => Boolean(p));
    if (found.length) {
      steps.push(`nema stranica proizvoda → ${found.length} stranica usluga (dodaje se kao „proizvod” kampanje)`);
      products.push(...found);
    }
  }
  return { method: candidates.size && steps[0]?.startsWith("sitemap") ? "sitemap" : "crawl", steps, scanned: all.size, products };
}
