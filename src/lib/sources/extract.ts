/**
 * Deterministic extraction from HTML. No AI involved — everything returned here
 * is literally present in the page, with a locator describing where it came from.
 */

export type PageMeta = {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  siteName: string;
  lang: string;
  themeColor: string;
  headings: string[];
  text: string;
};

export type ExtractedOffer = { name: string; sku: string; price: number | null; currency: string; ean: string; availability: string };
export type ExtractedProduct = {
  name: string;
  description: string;
  sku: string;
  brand: string;
  images: string[];
  category: string;
  offers: ExtractedOffer[];
  properties: { name: string; value: string }[];
  rating: { value: number; count: number } | null;
};
export type ExtractedFaq = { question: string; answer: string };

const decodeEntities = (s: string) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));

export const clean = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function metaContent(html: string, attr: "name" | "property", key: string) {
  const re = new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0];
  if (!tag) return "";
  return decodeEntities(tag.match(/content=["']([^"']*)["']/i)?.[1] ?? "").trim();
}

export function extractMeta(html: string): PageMeta {
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ");
  const headings = [...body.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map((m) => clean(m[1])).filter((h) => h && h.length < 160);
  return {
    title: clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ""),
    description: metaContent(html, "name", "description"),
    ogTitle: metaContent(html, "property", "og:title"),
    ogDescription: metaContent(html, "property", "og:description"),
    ogImage: metaContent(html, "property", "og:image"),
    siteName: metaContent(html, "property", "og:site_name"),
    lang: html.match(/<html[^>]+lang=["']([^"']+)["']/i)?.[1] ?? "",
    themeColor: metaContent(html, "name", "theme-color"),
    headings: [...new Set(headings)].slice(0, 40),
    text: clean(body).slice(0, 20000),
  };
}

export function extractJsonLd(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim());
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (item && typeof item === "object" && Array.isArray((item as { "@graph"?: unknown[] })["@graph"])) out.push(...(item as { "@graph": unknown[] })["@graph"]);
        else out.push(item);
      }
    } catch {
      /* malformed JSON-LD is ignored, not guessed */
    }
  }
  return out;
}

const typeIs = (node: unknown, t: string) => {
  const ty = (node as { "@type"?: unknown })?.["@type"];
  return ty === t || (Array.isArray(ty) && ty.includes(t));
};
const str = (v: unknown) => (typeof v === "string" ? clean(v) : typeof v === "number" ? String(v) : "");

export function extractProducts(html: string): ExtractedProduct[] {
  return extractJsonLd(html)
    .filter((n) => typeIs(n, "Product"))
    .map((n) => {
      const p = n as Record<string, unknown>;
      const offersNode = p.offers as Record<string, unknown> | Record<string, unknown>[] | undefined;
      const offerList: Record<string, unknown>[] = Array.isArray(offersNode)
        ? offersNode
        : offersNode && Array.isArray(offersNode.offers)
          ? (offersNode.offers as Record<string, unknown>[])
          : offersNode
            ? [offersNode]
            : [];
      const images = Array.isArray(p.image) ? p.image.map(str) : p.image ? [str(p.image)] : [];
      const rating = p.aggregateRating as Record<string, unknown> | undefined;
      return {
        name: str(p.name),
        description: str(p.description),
        sku: str(p.sku),
        brand: str((p.brand as Record<string, unknown>)?.name ?? p.brand),
        images: images.filter(Boolean),
        category: str(p.category),
        offers: offerList.map((o) => ({
          name: str(o.name),
          sku: str(o.sku),
          price: typeof o.price === "number" ? o.price : o.price ? Number(o.price) : null,
          currency: str(o.priceCurrency) || "EUR",
          ean: str(o.gtin13 ?? o.gtin),
          availability: str(o.availability).replace("https://schema.org/", ""),
        })),
        properties: Array.isArray(p.additionalProperty)
          ? (p.additionalProperty as Record<string, unknown>[]).map((pv) => ({ name: str(pv.name), value: str(pv.value) })).filter((x) => x.name)
          : [],
        rating: rating ? { value: Number(rating.ratingValue), count: Number(rating.reviewCount ?? rating.ratingCount ?? 0) } : null,
      };
    });
}

export function extractFaq(html: string): ExtractedFaq[] {
  return extractJsonLd(html)
    .filter((n) => typeIs(n, "FAQPage"))
    .flatMap((n) => ((n as { mainEntity?: unknown[] }).mainEntity ?? []) as Record<string, unknown>[])
    .map((q) => ({ question: str(q.name), answer: str((q.acceptedAnswer as Record<string, unknown>)?.text) }))
    .filter((q) => q.question && q.answer);
}

/**
 * Parse values like "100 g: 74 g; 1 porcija (30 g): 22 g; Dnevna doza (90 g): 67 g; *RDI (90 g): 134 %".
 * Returns null if the value does not look like a nutrition row.
 */
export function parseNutritionValue(nutrient: string, value: string) {
  const parts = value.split(";").map((s) => s.trim()).filter(Boolean);
  if (!parts.length || !parts.every((p) => p.includes(":"))) return null;
  const row = { nutrient, per100g: "", perServing: "", perDailyDose: "", rdi: "", servingLabel: "", dailyLabel: "" };
  for (const part of parts) {
    const idx = part.lastIndexOf(":");
    const label = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (/^\*?RDI/i.test(label)) row.rdi = v;
    else if (/^100\s*(g|ml)/i.test(label)) row.per100g = v;
    else if (/porcij|serving|mjeric/i.test(label)) {
      row.perServing = v;
      row.servingLabel = label;
    } else if (/dnevna doza|daily/i.test(label)) {
      if (!row.perDailyDose) {
        row.perDailyDose = v;
        row.dailyLabel = label;
      }
    } else return null;
  }
  return row;
}

/** Parse a number with Croatian or English decimal separator ("22,5" / "22.5"). */
export const parseNum = (s: string) => {
  const m = s.replace(",", ".").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
