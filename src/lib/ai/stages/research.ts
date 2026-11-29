import type { BrandIntelligence, Source, Statement } from "@/lib/domain/schemas";
import { BrandAnalysisOutput, type BrandAnalysisOutput as BrandAnalysisOutputT } from "@/lib/ai/schemas";
import { brandResearchPrompt } from "@/lib/ai/prompts";
import { researchProduct } from "@/lib/services/product-research";
import { ensureBrandSources, fetchSource } from "@/lib/services/sources";
import { AppError } from "@/lib/util/errors";
import { nowIso } from "@/lib/util/ids";
import type { StageHandler } from "./types";

/* ───────────── 1. Briefing ───────────── */

export const briefingStage: StageHandler = async ({ bundle }) => {
  const { campaign, brand, products } = bundle;
  const b = campaign.brief;
  const required: [string, string][] = [
    ["Naziv brenda", brand.name],
    ["Kampanjski cilj", b.objective],
    ["Ciljana publika", b.audience || brand.targetAudience],
    ["Tržište", b.market || brand.market],
  ];
  const missing = required.filter(([, v]) => !v?.trim()).map(([k]) => k);
  if (!products.length && !brand.productsText.trim()) missing.push("Barem jedan proizvod");
  if (!b.formats.length) missing.push("Barem jedan format");
  const recommended: [string, string][] = [
    ["Web-stranica", brand.website],
    ["Instagram profil", brand.instagramHandle],
    ["Ton komunikacije", b.tone || brand.toneOfVoice],
    ["Audience insight", b.insight],
    ["Ograničenja", b.constraints],
  ];
  const warnings = recommended.filter(([, v]) => !v?.trim()).map(([k]) => `Preporučeno polje nije popunjeno: ${k}`);
  products.filter((p) => !p.url).forEach((p) => warnings.push(`Proizvod "${p.name}" nema URL službene stranice — podaci se ne mogu automatski provjeriti.`));
  if (missing.length) throw new AppError(`Brief nije potpun. Nedostaje: ${missing.join(", ")}`, 422, "brief_incomplete", { missing });
  return { output: { ok: true, missing, warnings, productCount: products.length, formats: b.formats }, mode: "deterministic", provider: "rules", model: "brief-validator-v1" };
};

/* ───────────── 2. Brand research ───────────── */

function deterministicFacts(sources: Source[]): Partial<Record<keyof BrandIntelligence, Statement[]>> {
  const out: Partial<Record<keyof BrandIntelligence, Statement[]>> = { positioning: [], colorsAndTypography: [], contentCategories: [], targetAudience: [] };
  for (const s of sources.filter((x) => x.fetchStatus === "fetched" && x.kind === "official_website")) {
    const line = (k: string) => s.excerpt.split("\n").find((l) => l.startsWith(`${k}: `))?.slice(k.length + 2) ?? "";
    const desc = line("META DESCRIPTION");
    const title = line("TITLE");
    const theme = line("META THEME-COLOR");
    const lang = line("HTML LANG");
    const headings = line("HEADINGS");
    if (title) out.positioning!.push({ text: `Naslov službene stranice: „${title}”.`, kind: "verified_fact", sourceIds: [s.id], confidence: "high" });
    if (desc) out.positioning!.push({ text: `Službeni meta opis: „${desc}”.`, kind: "verified_fact", sourceIds: [s.id], confidence: "high" });
    if (theme)
      out.colorsAndTypography!.push({
        text: `Web-stranica deklarira theme-color ${theme} (meta oznaka). To je tehnički podatak stranice, ne potvrda brand booka.`,
        kind: "verified_fact",
        sourceIds: [s.id],
        confidence: "high",
      });
    if (lang) out.targetAudience!.push({ text: `Jezik stranice: ${lang}.`, kind: "verified_fact", sourceIds: [s.id], confidence: "high" });
    if (headings) out.contentCategories!.push({ text: `Naslovi/navigacija stranice uključuju: ${headings.split(" | ").slice(0, 8).join(", ")}.`, kind: "observation", sourceIds: [s.id], confidence: "medium" });
  }
  return out;
}

export const brandResearchStage: StageHandler = async ({ ctx, bundle, providers, opts, recordPrompt, warn }) => {
  const { brand, campaign } = bundle;
  let sources = await ensureBrandSources(ctx, brand, campaign.brief.references.map((url) => ({ url, kind: "other" as const })));
  sources = await Promise.all(sources.filter((s) => s.kind !== "product_page").map(async (s) => (await fetchSource(ctx, s, opts.force)).source));
  const unavailable = sources.filter((s) => s.fetchStatus !== "fetched");
  unavailable.forEach((s) => warn(`Izvor nije dostupan (${s.kind}): ${s.url} — ${s.error}`));

  const prompt = brandResearchPrompt(brand, campaign, sources);
  const promptId = await recordPrompt({ ...prompt, provider: providers.text.name, model: providers.text.model });
  const det = deterministicFacts(sources);

  const result = await providers.text.generate({
    ...prompt,
    schema: BrandAnalysisOutput,
    mock: (): BrandAnalysisOutputT => ({
      positioning: [],
      toneOfVoice: brand.toneOfVoice || campaign.brief.tone ? [{ text: `Ton komunikacije prema unosu korisnika: ${campaign.brief.tone || brand.toneOfVoice}.`, kind: "assumption", sourceIds: [], confidence: "medium" }] : [],
      targetAudience: [{ text: `Ciljana publika prema briefu: ${campaign.brief.audience || brand.targetAudience || "nije navedena"}.`, kind: "assumption", sourceIds: [], confidence: "medium" }],
      visualIdentity: [{ text: "Vizualni identitet nije analiziran: mock način ne interpretira slike, a Instagram feed nije dostupan za automatski dohvat.", kind: "assumption", sourceIds: [], confidence: "low" }],
      colorsAndTypography: [],
      contentCategories: [],
      competitiveContext: brand.competitors.length ? [{ text: `Konkurenti prema unosu korisnika: ${brand.competitors.join(", ")}. Nisu analizirani.`, kind: "assumption", sourceIds: [], confidence: "low" }] : [],
      recommendations: [
        { text: "Edukativni sadržaj (deklaracija, doziranje, rutina) bez obećanja rezultata — sigurno i spremljivo.", kind: "recommendation", sourceIds: [], confidence: "medium" },
        { text: "Svaku brojčanu tvrdnju vezati uz točan SKU i službenu stranicu proizvoda.", kind: "recommendation", sourceIds: [], confidence: "high" },
        { text: "Ambalažu prikazivati isključivo iz službenog packshota kao zaseban sloj.", kind: "recommendation", sourceIds: [], confidence: "high" },
      ],
      limitations: ["MOCK način: AI analiza nije izvršena (nema ANTHROPIC_API_KEY). Prikazane su samo činjenice izvučene iz izvora i pretpostavke iz briefa."],
    }),
  });

  // Guard: a "verified_fact" must cite at least one fetched source; otherwise it is downgraded.
  const fetched = new Set(sources.filter((s) => s.fetchStatus === "fetched").map((s) => s.id));
  let downgraded = 0;
  const guard = (list: Statement[]) =>
    list.map((s) => {
      const valid = s.sourceIds.filter((id) => fetched.has(id));
      if ((s.kind === "verified_fact" || s.kind === "observation") && !valid.length) {
        downgraded++;
        return { ...s, kind: "assumption" as const, sourceIds: [] };
      }
      return { ...s, sourceIds: valid.length ? valid : s.sourceIds.filter((id) => sources.some((x) => x.id === id)) };
    });
  const d = result.data;
  const intel: BrandIntelligence = {
    positioning: [...(det.positioning ?? []), ...guard(d.positioning)],
    toneOfVoice: guard(d.toneOfVoice),
    targetAudience: [...(det.targetAudience ?? []), ...guard(d.targetAudience)],
    visualIdentity: guard(d.visualIdentity),
    colorsAndTypography: [...(det.colorsAndTypography ?? []), ...guard(d.colorsAndTypography)],
    contentCategories: [...(det.contentCategories ?? []), ...guard(d.contentCategories)],
    competitiveContext: guard(d.competitiveContext),
    recommendations: guard(d.recommendations),
    limitations: [
      ...d.limitations,
      ...unavailable.map((s) => `${s.kind === "instagram" ? "Instagram" : "Izvor"} ${s.url} nije dostupan: ${s.error}`),
    ],
    generatedAt: nowIso(),
    mode: providers.text.mode,
    runId: undefined,
  };
  if (downgraded) warn(`${downgraded} AI izjava označenih kao činjenica nije imalo valjan izvor — preklasificirano u pretpostavke.`);
  await ctx.repo.update("brands", brand.id, { intelligence: intel, updatedAt: nowIso() });
  return { output: { promptId, intelligence: intel, sourceCount: sources.length, unavailable: unavailable.length }, mode: providers.text.mode, provider: providers.text.name, model: result.model };
};

/* ───────────── 3. Product research ───────────── */

export const productResearchStage: StageHandler = async ({ ctx, bundle, opts, warn }) => {
  if (!bundle.products.length) throw new AppError("Kampanja nema odabranih proizvoda. Ispod klikni „Dodaj sve” (proizvodi brenda) ili „Pronađi proizvode na stranici”, pa pokreni fazu ponovno.", 422);
  const results = [];
  for (const p of bundle.products) {
    const r = await researchProduct(ctx, p, opts.force);
    r.warnings.forEach(warn);
    results.push(r);
  }
  return { output: { products: results, note: "Podaci o proizvodu izvlače se deterministički iz službenih stranica (JSON-LD). AI ne generira činjenice o proizvodu." }, mode: "deterministic", provider: "extractor", model: "jsonld-product-v1" };
};
