import { readFileSync } from "node:fs";
import path from "node:path";

type Speller = { spell(w: string): boolean; suggest(w: string): string[] };
let speller: Promise<Speller> | null = null;

/** Domain vocabulary not in the general Croatian dictionary. */
export const DOMAIN_WORDS = [
  "kreatin", "kreatina", "kreatinom", "monohidrat", "monohidrata", "whey", "shaker", "shakea", "shake", "bcaa", "digezyme", "bromelain",
  "grass-fed", "fed", "grass", "protein", "proteinski", "proteinskog", "proteinska", "suplement", "suplementi", "suplemenata", "ultrafiltrirani",
  "sukraloza", "sukraloze", "hidrolizat", "izolat", "koncentrat", "gym", "fitness", "workout", "lifestyle", "online", "webshop", "instagram",
  "gourmet", "vanilla", "ml", "mg", "kcal", "kj", "kg", "g", "cookies", "cream", "unflavoured", "mjerica", "mjericu", "mjerice", "porcija", "porciju", "porcije",
];

function dictDir() {
  return path.join(process.cwd(), "node_modules", "dictionary-hr");
}

export async function getSpeller(): Promise<Speller> {
  if (!speller) {
    speller = (async () => {
      const { loadModule } = await import("hunspell-asm");
      const factory = await loadModule();
      const aff = factory.mountBuffer(readFileSync(path.join(dictDir(), "index.aff")), "hr.aff");
      const dic = factory.mountBuffer(readFileSync(path.join(dictDir(), "index.dic")), "hr.dic");
      return factory.create(aff, dic) as unknown as Speller;
    })();
  }
  return speller;
}

export type SpellIssue = { word: string; suggestions: string[] };

/**
 * Hunspell check against the Croatian dictionary. Hashtags, handles, URLs,
 * numbers, ALL-CAPS acronyms and brand/product vocabulary are skipped.
 */
export async function spellCheck(text: string, extraWords: string[] = []): Promise<SpellIssue[]> {
  const sp = await getSpeller();
  const allow = new Set([...DOMAIN_WORDS, ...extraWords].map((w) => w.toLowerCase()));
  const cleaned = text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#@][\p{L}\p{N}_.]+/gu, " ")
    .replace(/\b[\p{L}]+\.(hr|com|eu)\b/giu, " ");
  const words = cleaned.match(/[\p{L}][\p{L}'-]*/gu) ?? [];
  const seen = new Set<string>();
  const issues: SpellIssue[] = [];
  for (const raw of words) {
    const w = raw.replace(/^[-']+|[-']+$/g, "");
    if (w.length < 2 || seen.has(w)) continue;
    seen.add(w);
    if (allow.has(w.toLowerCase())) continue;
    if (/^[\p{Lu}\d]+$/u.test(w) && w.length <= 5) continue; // acronyms
    if (sp.spell(w) || sp.spell(w.toLowerCase())) continue;
    // compounds with hyphen: accept if each part is valid
    if (w.includes("-") && w.split("-").every((p) => !p || allow.has(p.toLowerCase()) || sp.spell(p) || sp.spell(p.toLowerCase()))) continue;
    issues.push({ word: w, suggestions: sp.suggest(w).slice(0, 3) });
  }
  return issues;
}

/** Typographic checks that do not need a dictionary. */
export function typographyIssues(text: string): string[] {
  const out: string[] = [];
  if (/ {2,}/.test(text)) out.push("Dvostruki razmak");
  if (/\s[,.!?;:](?!\.)/.test(text.replace(/\s\.\.\./g, ""))) out.push("Razmak ispred interpunkcije");
  if (/([!?])\1{1,}/.test(text)) out.push("Ponovljeni uskličnici/upitnici");
  if (/\b(\p{L}+)\s+\1\b/iu.test(text)) out.push("Ponovljena riječ");
  if ((text.match(/"/g) ?? []).length % 2 === 1) out.push("Neuparen navodnik");
  return out;
}
