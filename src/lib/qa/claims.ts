import type { Product, QAStatus, Severity } from "@/lib/domain/schemas";
import { parseNum } from "@/lib/sources/extract";

export type FoundClaim = { text: string; kind: "numeric" | "health" | "performance" | "price" | "prohibited"; numbers: { value: number; unit: string }[] };
export type ClaimVerdict = { claim: FoundClaim; status: QAStatus; severity: Severity; details: string; evidence: string[] };

const UNIT = "(g|mg|µg|mcg|kcal|kj|ml|l|%|kom|mjeric[aeu]?)";
const NUMBER_UNIT = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${UNIT}(?![\\p{L}])`, "giu");

export const PROHIBITED: { re: RegExp; why: string }[] = [
  { re: /\b(izlije[čc]i|lije[čc]i|lijek za|terapij)/iu, why: "Tvrdnja o liječenju bolesti (zabranjeno za hranu/dodatke prehrani)" },
  { re: /\b(garantira|zajam[čc]en|sigurn[io] rezultat|100\s?% rezultat)/iu, why: "Zajamčeni rezultat" },
  { re: /\b(bez nuspojava|potpuno siguran za sve)/iu, why: "Apsolutna sigurnosna tvrdnja" },
  { re: /\b(mr[šs]av(i|ljenj|iš)|skida kilograme|topi masno|sagorijeva mast|detoks)/iu, why: "Tvrdnja o mršavljenju/detoksu bez odobrene osnove" },
  { re: /\b(klini[čc]ki dokazan|znanstveno dokazan)/iu, why: "Tvrdnja o kliničkom dokazu bez priloženog izvora" },
  { re: /\b(najbolji na svijetu|br(oj)?\.?\s?1 na svijetu|čudotvor)/iu, why: "Neprovjerljiva superlativna tvrdnja" },
];
const PERFORMANCE = /\b(izvedb|snag[aeu]|mi[šs]i[ćc]n|oporav|izdr[žz]ljiv|performans|energij|ponavljanj)/iu;
const HEALTH = /\b(zdravl|imunitet|probav|kosti|srce|kolesterol|metaboliz)/iu;
const PRICE = /(€|\beur\b|\bkn\b|cijen[aeu]|popust|akcij[aeu]|besplatn)/iu;
const PRODUCT_TERMS = /\b(protein|kreatin|whey|sirutk|suplement|dodat(ak|ci|ka)|proizvod|formul|kapsul|prah|shake)/iu;
const QUALIFIER = /\b(ako|kada|ovisi|individualn|može|mogu|provjeri|pročitaj|uspoređuj|na deklaraciji|etiket)/iu;

/** Split copy into sentences and keep the ones that make a claim. */
export function extractClaims(text: string): FoundClaim[] {
  const sentences = text
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: FoundClaim[] = [];
  for (const s of [...new Set(sentences)]) {
    const numbers = [...s.matchAll(NUMBER_UNIT)].map((m) => ({ value: Number(m[1].replace(",", ".")), unit: m[2].toLowerCase().replace(/^mjeric.*/, "mjerica") }));
    if (PROHIBITED.some((p) => p.re.test(s))) out.push({ text: s, kind: "prohibited", numbers });
    else if (PRICE.test(s) && /\d/.test(s)) out.push({ text: s, kind: "price", numbers: [...s.matchAll(/(\d+(?:[.,]\d{1,2})?)/g)].map((m) => ({ value: Number(m[1].replace(",", ".")), unit: "€" })) });
    else if (numbers.length) out.push({ text: s, kind: "numeric", numbers });
    else if (PERFORMANCE.test(s) && PRODUCT_TERMS.test(s) && !QUALIFIER.test(s) && /\b(povećava|poboljšava|daje|omogućuje|pomaže|ubrzava|jača|gradi|osigurava)\b/iu.test(s)) out.push({ text: s, kind: "performance", numbers });
    else if (HEALTH.test(s) && PRODUCT_TERMS.test(s) && /\b(povećava|poboljšava|jača|štiti|pomaže|regulira)\b/iu.test(s)) out.push({ text: s, kind: "health", numbers });
  }
  return out;
}

type Evidence = { value: number; unit: string; where: string; product: Product; nutrition: boolean; conflictKey?: string };

function productEvidence(products: Product[]): Evidence[] {
  const ev: Evidence[] = [];
  const push = (text: string, where: string, product: Product, nutrition: boolean) => {
    for (const m of text.matchAll(NUMBER_UNIT)) ev.push({ value: Number(m[1].replace(",", ".")), unit: m[2].toLowerCase().replace(/^mjeric.*/, "mjerica"), where, product, nutrition });
  };
  for (const p of products) {
    push(p.servingSize, `${p.name}: veličina doze`, p, false);
    push(p.selectedVariantName, `${p.name}: odabrana varijanta (JSON-LD Offer.name)`, p, false);
    push(p.usage, `${p.name}: upotreba`, p, false);
    for (const f of p.facts) push(f.value, `${p.name}: ${f.label} (${f.locator})`, p, false);
    for (const n of p.nutrition) {
      for (const [col, v] of [["100 g", n.per100g], ["porcija", n.perServing], ["dnevna doza", n.perDailyDose]] as const) push(v, `${p.name}: ${n.nutrient} / ${col}`, p, true);
    }
  }
  return ev;
}

/** Numbers that appear in any of the product's conflicts. */
function conflictNumbers(p: Product) {
  return new Set(p.conflicts.flatMap((c) => c.values.map((v) => parseNum(v.value))).filter((x): x is number => x !== null));
}

export function verifyClaims(claims: FoundClaim[], products: Product[]): ClaimVerdict[] {
  const evidence = productEvidence(products);
  return claims.map((claim): ClaimVerdict => {
    if (claim.kind === "prohibited") {
      const why = PROHIBITED.find((p) => p.re.test(claim.text))?.why ?? "Zabranjena tvrdnja";
      return { claim, status: "FAIL", severity: "critical", details: why, evidence: [] };
    }
    if (claim.kind === "price") {
      const p = products.find((x) => x.price && claim.numbers.some((n) => Math.abs(n.value - x.price!.amount) < 0.005));
      if (!p) return { claim, status: "FAIL", severity: "critical", details: "Cijena u objavi ne odgovara nijednoj aktualno provjerenoj cijeni proizvoda.", evidence: [] };
      const ageH = (Date.now() - Date.parse(p.price!.checkedAt)) / 36e5;
      return {
        claim,
        status: "HUMAN_REVIEW",
        severity: ageH > 24 ? "critical" : "major",
        details: `Cijena odgovara provjeri od ${p.price!.checkedAt} (${ageH.toFixed(0)} h). Cijene se mijenjaju — potvrditi na dan objave.`,
        evidence: [`${p.name}: ${p.price!.amount} ${p.price!.currency}`],
      };
    }
    if (claim.kind === "performance" || claim.kind === "health") {
      return {
        claim,
        status: "HUMAN_REVIEW",
        severity: "critical",
        details: "Tvrdnja o učinku/zdravlju. Mora odgovarati odobrenoj zdravstvenoj tvrdnji (EU 1924/2006 / 432/2012) uz uvjete uporabe — potrebna pravna/stručna provjera.",
        evidence: [],
      };
    }
    // numeric
    const results = claim.numbers.map((n) => {
      const matches = evidence.filter((e) => e.unit === n.unit && Math.abs(e.value - n.value) < 1e-6);
      return { n, matches };
    });
    const unmatched = results.filter((r) => !r.matches.length);
    if (unmatched.length) {
      return {
        claim,
        status: "HUMAN_REVIEW",
        severity: "critical",
        details: `Vrijednost ${unmatched.map((u) => `${u.n.value} ${u.n.unit}`).join(", ")} nije pronađena u provjerenim podacima proizvoda kampanje.`,
        evidence: [],
      };
    }
    const flags: string[] = [];
    for (const r of results) {
      for (const m of r.matches) {
        if (conflictNumbers(m.product).has(r.n.value) && m.product.conflicts.some((c) => c.values.some((v) => parseNum(v.value) === r.n.value))) {
          flags.push(`${r.n.value} ${r.n.unit} je dio konflikta podataka za ${m.product.name}`);
        }
        if (m.nutrition && m.product.selectedVariantName && !m.product.nutritionScope.includes(m.product.selectedVariantName)) {
          flags.push(`Nutritivni podatak odnosi se na drugu varijantu od odabrane (${m.product.selectedVariantName})`);
        }
      }
    }
    const ev = results.flatMap((r) => r.matches.slice(0, 2).map((m) => `${r.n.value} ${r.n.unit} ← ${m.where}`));
    if (flags.length) return { claim, status: "HUMAN_REVIEW", severity: "critical", details: [...new Set(flags)].join("; "), evidence: ev };
    return { claim, status: "PASS", severity: "critical", details: "Sve vrijednosti pronađene u službenim podacima proizvoda.", evidence: ev };
  });
}
