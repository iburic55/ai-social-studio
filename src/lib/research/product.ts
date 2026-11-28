import type { NutritionRow, Product, ProductConflict, ProductFact } from "@/lib/domain/schemas";
import { extractFaq, extractProducts, parseNum, parseNutritionValue, type ExtractedFaq, type ExtractedProduct } from "@/lib/sources/extract";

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
