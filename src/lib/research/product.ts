import type { NutritionRow, Product, ProductConflict, ProductFact } from "@/lib/domain/schemas";
import { clean, extractFaq, extractMeta, extractProducts, parseNum, parseNutritionValue, type ExtractedFaq, type ExtractedProduct } from "@/lib/sources/extract";

/** Property names we promote to first-class product fields (GymBeam-style JSON-LD; generic fallbacks included). */
const FIELD_MAP: Record<string, string[]> = {
  servingSize: ["Veličina doze", "Serving size", "Veličina porcije"],
  usage: ["Upotreba", "Usage", "Način upotrebe"],
  composition: ["Marketing Composition", "Sastav", "Sastojci", "Ingredients"],
  ean: ["EAN", "GTIN"],
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

export type ProductResearch = Pick<
  Product,
  | "name"
  | "sku"
  | "selectedVariantSku"
  | "selectedVariantName"
  | "ean"
  | "description"
  | "composition"
  | "usage"
  | "servingSize"
  | "nutrition"
  | "nutritionScope"
  | "variants"
  | "price"
  | "officialImageUrls"
  | "facts"
  | "conflicts"
> & { faq: ExtractedFaq[]; warnings: string[] };

const NON_NUTRIENT = /tarifni|težina|dužina|širina|visina|broj|ocjena|kategorij|redesign/i;

/**
 * Build structured product research from an official product page.
 * Only values literally present in the page are used. Each fact records its source and locator.
 */
export function researchProductFromHtml(html: string, sourceId: string, fetchedAt: string, preferredVariant?: string): ProductResearch | null {
  const products = extractProducts(html);
  if (!products.length) return null;
  const p: ExtractedProduct = products[0];
  const faq = extractFaq(html);
  const warnings: string[] = [];
  const prop = (names: string[]) => p.properties.find((x) => names.some((n) => n.toLowerCase() === x.name.toLowerCase()))?.value ?? "";

  const facts: ProductFact[] = [];
  const nutrition: (NutritionRow & { servingLabel?: string; dailyLabel?: string })[] = [];
  for (const pr of p.properties) {
    const parsed = NON_NUTRIENT.test(pr.name) ? null : parseNutritionValue(pr.name, pr.value);
    if (parsed) nutrition.push(parsed);
    else facts.push({ key: slug(pr.name), label: pr.name, value: pr.value, sourceId, locator: "JSON-LD Product.additionalProperty" });
  }
  facts.unshift(
    { key: "name", label: "Naziv", value: p.name, sourceId, locator: "JSON-LD Product.name" },
    { key: "sku", label: "SKU (matični)", value: p.sku, sourceId, locator: "JSON-LD Product.sku" },
  );
  if (p.description) facts.push({ key: "description", label: "Opis", value: p.description, sourceId, locator: "JSON-LD Product.description" });
  faq.forEach((q, i) => facts.push({ key: `faq_${i + 1}`, label: `FAQ: ${q.question}`, value: q.answer, sourceId, locator: "JSON-LD FAQPage" }));

  // Variant whose EAN matches the page's EAN property = the variant the nutrition data describes.
  const pageEan = prop(FIELD_MAP.ean);
  const defaultOffer = p.offers.find((o) => pageEan && o.ean === pageEan);
  const preferred = preferredVariant ? p.offers.find((o) => o.name.toLowerCase().includes(preferredVariant.toLowerCase()) || o.sku === preferredVariant) : undefined;
  const selected = preferred ?? defaultOffer ?? p.offers[0];
  if (preferred && defaultOffer && preferred.sku !== defaultOffer.sku) {
    warnings.push(`Nutritivne vrijednosti na stranici odnose se na varijantu "${defaultOffer.name}", ne na odabranu "${preferred.name}". Provjeri etiketu odabrane varijante.`);
  }

  const conflicts = detectConflicts(p, faq, nutrition, sourceId);
  const servingFirst = nutrition.find((n) => n.perServing)?.servingLabel ?? "";
  return {
    name: p.name.replace(/\s+/g, " ").trim(),
    sku: p.sku,
    selectedVariantSku: selected?.sku ?? "",
    selectedVariantName: selected?.name ?? "",
    ean: selected?.ean || pageEan,
    description: p.description,
    composition: prop(FIELD_MAP.composition),
    usage: prop(FIELD_MAP.usage),
    servingSize: prop(FIELD_MAP.servingSize) || servingFirst,
    nutrition: nutrition.map(({ nutrient, per100g, perServing, perDailyDose, rdi }) => ({ nutrient, per100g, perServing, perDailyDose, rdi })),
    nutritionScope: defaultOffer
      ? `Vrijednosti iz JSON-LD podataka stranice za varijantu "${defaultOffer.name}" (EAN ${defaultOffer.ean}). Druge varijante/okusi mogu imati drukčije vrijednosti.`
      : "Vrijednosti iz JSON-LD podataka stranice; varijanta na koju se odnose nije jednoznačno označena.",
    variants: p.offers.map((o) => ({ name: o.name, sku: o.sku, price: o.price, currency: o.currency, ean: o.ean })),
    price: selected && selected.price != null ? { amount: selected.price, currency: selected.currency, checkedAt: fetchedAt, sourceId } : null,
    officialImageUrls: p.images,
    facts,
    conflicts,
    faq,
    warnings,
  };
}

/** Collect every stated "X g <nutrient> per serving" across structured data, description and FAQ and flag disagreement. */
export function detectConflicts(p: ExtractedProduct, faq: ExtractedFaq[], nutrition: NutritionRow[], sourceId: string): ProductConflict[] {
  const checks: { key: string; label: string; nutrient: RegExp; textRe: RegExp; propRe: RegExp }[] = [
    { key: "protein_per_serving", label: "Proteini po porciji", nutrient: /^protein|bjelan/i, textRe: /(\d+(?:[.,]\d+)?)\s*g\s+(?:proteina|bjelančevina)/gi, propRe: /^proteina po dozi/i },
    { key: "sugar_per_serving", label: "Šećeri po porciji", nutrient: /šećeri/i, textRe: /(\d+(?:[.,]\d+)?)\s*g\s+šećera/gi, propRe: /^šećera po dozi/i },
  ];
  const out: ProductConflict[] = [];
  for (const c of checks) {
    const values: ProductConflict["values"] = [];
    const row = nutrition.find((n) => c.nutrient.test(n.nutrient));
    if (row?.perServing) values.push({ value: row.perServing, sourceId, locator: `Nutritivna tablica (${row.nutrient}, po porciji)` });
    const pv = p.properties.find((x) => c.propRe.test(x.name));
    if (pv && parseNum(pv.value) !== null && parseNum(pv.value)! > 0) values.push({ value: `${Number(parseNum(pv.value)!.toFixed(2))} g`, sourceId, locator: `JSON-LD svojstvo "${pv.name}"` });
    for (const m of p.description.matchAll(c.textRe)) values.push({ value: `${m[1].replace(",", ".")} g`, sourceId, locator: "Opis proizvoda" });
    faq.forEach((q) => {
      for (const m of q.answer.matchAll(c.textRe)) values.push({ value: `${m[1].replace(",", ".")} g`, sourceId, locator: `FAQ: ${q.question}` });
    });
    const distinct = new Set(values.map((v) => parseNum(v.value)));
    if (distinct.size > 1) {
      out.push({ key: c.key, label: c.label, values, note: "Službeni izvori navode različite vrijednosti. Ne koristiti broj u objavi dok brend ne potvrdi točnu vrijednost s etikete." });
    }
  }
  return out;
}

/* ───────── fallback for shops without JSON-LD (e.g. ProcessWire / WordPress sites) ───────── */

const NUTRIENT = /energ|masti|zasićen|zasicen|ugljikohidrat|šećer|secer|vlakn|bjelančevin|bjelancevin|protein|sol\b|natrij|vitamin|kalcij|željez|magnez|kalij|fat|carbohydrate|sugar|fibre|fiber|salt/i;

const stripTags = (s: string) => clean(s);

/** Section text by class/id keyword, e.g. "sastojci" → the block that follows it (up to the next tab/section). */
function sectionText(html: string, keys: RegExp) {
  const re = new RegExp(`<(div|section|p|li)[^>]+(?:class|id)=["'][^"']*(?:${keys.source})[^"']*["'][^>]*>([\\s\\S]{0,3000}?)</(?:div|section)>`, "i");
  const t = clean(html.match(re)?.[2] ?? "");
  return t.length > 3 ? t.slice(0, 1200) : "";
}

/** First element whose class/id/itemprop mentions price/cijena and holds an amount, e.g. "3.58 €". */
function priceFromHtml(html: string): { amount: number; currency: string } | null {
  const item = html.match(/itemprop=["']price["'][^>]*content=["']([\d.,]+)["']/i)?.[1];
  if (item) return { amount: Number(item.replace(",", ".")), currency: "EUR" };
  for (const m of html.matchAll(/<[a-z]+[^>]+(?:class|id)=["'][^"']*(?:price|cijena)[^"']*["'][^>]*>([\s\S]{0,120}?)</gi)) {
    const v = clean(m[1]).match(/(\d{1,5}(?:[.,]\d{2}))\s*(€|EUR|kn|HRK)/i);
    if (v) return { amount: Number(v[1].replace(",", ".")), currency: /kn|hrk/i.test(v[2]) ? "HRK" : "EUR" };
  }
  return null;
}

/**
 * Deterministic research from plain HTML: Open Graph / meta / h1 for the name, description and official image,
 * the first table whose rows are nutrients for the nutrition declaration, and a "Sastojci / Ingredients" block.
 * Weaker than JSON-LD (no SKU/EAN/variants), so it is flagged for human review.
 */
export function researchProductFromPlainHtml(html: string, sourceId: string, fetchedAt: string): ProductResearch | null {
  const meta = extractMeta(html);
  const h1 = clean(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
  const siteSuffix = /\s*[|\-–—]\s*[^|\-–—]{2,40}$/;
  const name = (meta.ogTitle || meta.title).replace(siteSuffix, "").trim() || h1;
  // localhost images (site built from a dev machine) are unusable; a service page may have no image at all
  const image = /^https?:\/\/(localhost|127\.|0\.0\.0\.0)/i.test(meta.ogImage) ? "" : meta.ogImage;
  if (!name || !(image || meta.description || meta.ogDescription)) return null;

  // nutrition: first <table> with ≥3 two-cell rows that look like nutrients
  const nutrition: NutritionRow[] = [];
  let scope = "";
  for (const t of html.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const rows = [...t[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => [...r[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => clean(c[1])));
    const nut = rows.filter((r) => r.length >= 2 && NUTRIENT.test(r[0]) && /\d/.test(r[1]));
    if (nut.length >= 3) {
      const before = clean(html.slice(Math.max(0, (t.index ?? 0) - 400), t.index ?? 0)).slice(-120);
      scope = /100\s*(g|ml)/i.test(before) ? before.match(/[^.]*100\s*(g|ml)[^.]*/i)?.[0]?.trim() ?? "100 g" : before;
      nut.forEach((r) => nutrition.push({ nutrient: r[0], per100g: r[1], perServing: r[2] ?? "", perDailyDose: "", rdi: r[3] ?? "" }));
      break;
    }
  }
  const composition = sectionText(html, /sastojci|sastav|ingredients/);
  const description = meta.description || meta.ogDescription;
  const price = priceFromHtml(html);

  const facts: ProductFact[] = [
    { key: "name", label: "Naziv", value: name, sourceId, locator: meta.ogTitle ? "HTML meta og:title" : "HTML <h1>" },
  ];
  if (h1 && h1 !== name) facts.push({ key: "page_heading", label: "Naslov na stranici", value: h1, sourceId, locator: "HTML <h1>" });
  if (description) facts.push({ key: "description", label: "Opis", value: description, sourceId, locator: "HTML meta description" });
  if (composition) facts.push({ key: "composition", label: "Sastojci", value: composition, sourceId, locator: "HTML odjeljak „Sastojci”" });
  if (price) facts.push({ key: "price", label: "Cijena", value: `${price.amount} ${price.currency}`, sourceId, locator: "HTML element cijene" });
  nutrition.forEach((n) => facts.push({ key: `nutrition_${slug(n.nutrient)}`, label: `${n.nutrient} (${scope || "tablica"})`, value: n.per100g, sourceId, locator: "HTML tablica hranjivih vrijednosti" }));

  return {
    name,
    sku: "",
    selectedVariantSku: "",
    selectedVariantName: "",
    ean: "",
    description,
    composition,
    usage: "",
    servingSize: "",
    nutrition,
    nutritionScope: nutrition.length ? `Iz HTML tablice na stranici proizvoda (${scope || "jedinica nije navedena"}). Provjeri prema etiketi.` : "",
    variants: [],
    price: price ? { amount: price.amount, currency: price.currency, checkedAt: fetchedAt, sourceId } : null,
    officialImageUrls: image ? [image] : [],
    facts,
    conflicts: [],
    faq: [],
    warnings: ["Stranica nema strukturirane podatke (JSON-LD), pa su naziv, opis, slika, sastojci i hranjive vrijednosti izvučeni iz HTML-a. Provjeri ih prema etiketi prije objave."],
  };
}
