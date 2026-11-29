import type { Claim, ContentConcept, Product } from "@/lib/domain/schemas";
import { CopyOutput, StrategyOutput, type AIConcept, type AISlide, type CopyOutput as CopyOut } from "@/lib/ai/schemas";
import { copyPrompt, strategyPrompt } from "@/lib/ai/prompts";
import { AppError } from "@/lib/util/errors";
import { newId, nowIso } from "@/lib/util/ids";
import type { StageContext, StageHandler } from "./types";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/* ───────────── Mock templates (clearly labelled, no factual claims invented) ───────────── */

function mockConcepts(s: StageContext, count: number): AIConcept[] {
  const { brand, products, campaign } = s.bundle;
  const p0 = products[0];
  const pName = p0?.name.split("–")[0].trim() ?? brand.name;
  const tags = brand.brandHashtags.length ? brand.brandHashtags : [`#${brand.name.replace(/\s+/g, "")}`];
  const audience = campaign.brief.audience || brand.targetAudience;
  const all: AIConcept[] = [
    {
      title: `${pName}: bez kompliciranja`,
      marketingObjective: "Edukacija i spremanja objave",
      targetAudience: audience,
      funnelStage: "awareness",
      creativeConcept: "Edukativni karusel: kako pročitati deklaraciju prije kupnje.",
      brandFit: "MOCK: bez AI-ja — pristup slijedi ton i teme brenda iz analize.",
      hook: "Manje nagađanja. Više znanja.",
      keyMessage: "Prije kupnje provjeri deklaraciju: veličinu porcije, sastav i upute za upotrebu.",
      format: "carousel",
      cta: "Spremi objavu za sljedeću kupnju.",
      hashtags: tags,
      kpi: "Saves / reach (hipoteza — mjeriti nakon objave)",
      visualConcept: "Tamna studijska scena, lime svjetlosni akcenti, službeni packshot kao zaseban sloj.",
      productIds: p0 ? [p0.id] : [],
      claims: [],
    },
    {
      title: "Rutina pobjeđuje motivaciju",
      marketingObjective: "Angažman i komentari",
      targetAudience: audience,
      funnelStage: "engagement",
      creativeConcept: "Karusel o malim navikama koje čine trening održivim.",
      brandFit: "MOCK: bez AI-ja — pristup slijedi ton i teme brenda iz analize.",
      hook: "Snaga je u ponavljanju.",
      keyMessage: "Napredak dolazi iz dosljednosti, ne iz savršenog dana.",
      format: "carousel",
      cta: "Koji dio rutine najteže održavaš? Napiši u komentar.",
      hashtags: tags,
      kpi: "Komentari / reach (hipoteza)",
      visualConcept: "Dinamični svjetlosni tragovi u tamnoj teretani, bez prepoznatljivih lica.",
      productIds: products[1] ? [products[1].id] : p0 ? [p0.id] : [],
      claims: [],
    },
    {
      title: "Tvoj ritual prije treninga",
      marketingObjective: "Razmatranje proizvoda",
      targetAudience: audience,
      funnelStage: "consideration",
      creativeConcept: "Lifestyle objava: priprema za trening kao osobni ritual.",
      brandFit: "MOCK: bez AI-ja — pristup slijedi ton i teme brenda iz analize.",
      hook: "Tvoj trening. Tvoj ritual.",
      keyMessage: "Pripremi se na svoj način — odaberi ono što odgovara tvojim potrebama.",
      format: "single",
      cta: `Istraži ponudu na ${host(brand.website) || brand.name}.`,
      hashtags: tags,
      kpi: "Posjeti profilu / klikovi na link (hipoteza)",
      visualConcept: "Mirna jutarnja scena, torba za trening i ručnik, prostor za službeni packshot.",
      productIds: products.map((p) => p.id).slice(0, 1),
      claims: [],
    },
  ];
  return all.slice(0, count);
}

function verifiedProductLines(p: Product): { lines: string[]; claims: Claim[] } {
  const lines: string[] = [];
  const claims: Claim[] = [];
  const src = p.sourceIds[0];
  const conflicted = new Set(p.conflicts.map((c) => c.key));
  if (p.servingSize && src) {
    lines.push(`Veličina doze: ${p.servingSize}`);
    claims.push({ text: `Veličina doze: ${p.servingSize}`, type: "usage", sourceIds: [src], productId: p.id });
  }
  if (p.selectedVariantName) lines.push(`Varijanta: ${p.selectedVariantName.replace(/^.*?–\s*GymBeam\s*/i, "").trim() || p.selectedVariantName}`);
  if (!conflicted.size) lines.push("Detalji i deklaracija: službena stranica proizvoda");
  else lines.push("Deklaraciju provjeri na etiketi proizvoda");
  return { lines, claims };
}

function mockCopy(s: StageContext, concept: ContentConcept): CopyOut {
  const { products, brand } = s.bundle;
  const product = products.find((p) => concept.productIds.includes(p.id));
  const tags = concept.hashtags.length ? concept.hashtags : brand.brandHashtags;
  const verified = product ? verifiedProductLines(product) : { lines: [], claims: [] };
  const slides: AISlide[] =
    concept.format === "single"
      ? [{ layout: "hero", kicker: concept.funnelStage === "consideration" ? "Priprema" : "Rutina", headline: concept.hook, body: concept.keyMessage, ctaText: "", useProduct: Boolean(product) }]
      : [
          { layout: "hero", kicker: concept.title, headline: concept.hook, body: concept.keyMessage, ctaText: "", useProduct: Boolean(product) },
          { layout: "checklist", kicker: "Ukratko", headline: "Tri koraka", body: "Postavi realan cilj za ovaj tjedan\nPlaniraj trening unaprijed\nPrati napredak, ne savršenstvo", ctaText: "", useProduct: false },
          ...(product ? [{ layout: "product" as const, kicker: "Službeni podaci", headline: product.name.split("–")[0].trim(), body: verified.lines.join("\n"), ctaText: "", useProduct: true }] : []),
          { layout: "cta", kicker: "", headline: "Spremi za kasnije.", body: "", ctaText: concept.cta, useProduct: false },
        ];
  return {
    caption: `${concept.keyMessage}\n\n${concept.creativeConcept}\n\n${concept.cta}\n\n${tags.join(" ")}`,
    hashtags: tags,
    altText: `Grafika s naslovom „${concept.hook}” na tamnoj pozadini${product ? `, uz službenu fotografiju proizvoda ${product.name}` : ""}.`,
    slides,
    claims: verified.claims,
  };
}

/* ───────────── 4. Strategy ───────────── */

function sanitizeClaims(claims: AIConcept["claims"], s: StageContext): Claim[] {
  const known = new Set(s.bundle.sources.map((x) => x.id));
  const productIds = new Set(s.bundle.products.map((p) => p.id));
  return claims.map((c) => {
    const bad = c.sourceIds.filter((id) => !known.has(id));
    if (bad.length) s.warn(`Tvrdnja „${c.text.slice(0, 50)}…” referencira nepoznate izvore (${bad.join(", ")}) — uklonjeno, QA će je označiti.`);
    return { ...c, sourceIds: c.sourceIds.filter((id) => known.has(id)), productId: c.productId && productIds.has(c.productId) ? c.productId : null };
  });
}

/* ───────────── deterministic post-processing of AI copy ───────────── */

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** Sentences where the model narrates its own constraints instead of writing copy. */
const META = /(to je uputa za pripremu|nisu navedeni|nije navedeno|nisu navedene|nije potvrđen|nisu potvrđen|ne dodajemo napamet|u dostavljenim izvorima|u izvorima nije|prema izvorima|bez nagađanja|ne izmišljamo|nije prikazan|nisu prikazani|ograničenj)/i;

/** Remove source IDs and meta-commentary from public-facing copy (keeps sentence flow). */
export function cleanCopy(text: string): string {
  if (!text) return text;
  let t = text.replace(/\s*\((?:[^()]*?\b[0-9a-f]{8}-[0-9a-f]{4}-[^()]*?)\)/gi, "").replace(new RegExp(`\\s*\\[?${UUID.source}\\]?`, "gi"), "");
  t = t
    .split(/\n/)
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .filter((sent) => !META.test(sent))
        .join(" "),
    )
    .join("\n");
  return t.replace(/[ \t]+([.,;:!?])/g, "$1").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
}

/** Product names → distinctive keywords, so concepts get the products they actually talk about. */
export function matchProducts(text: string, products: { id: string; name: string }[]) {
  const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  const common = new Set(["gymbeam", "protein", "proteini", "1000", "okusa", "100"]);
  const lists = products.map((p) => ({ id: p.id, kw: new Set(words(p.name).filter((w) => !common.has(w))) }));
  // keep only keywords unique to one product
  const counts = new Map<string, number>();
  lists.forEach((l) => l.kw.forEach((w) => counts.set(w, (counts.get(w) ?? 0) + 1)));
  const alias: Record<string, string[]> = { kreatin: ["creatine", "kreatina", "kreatinom", "kreatinu"], whey: ["sirutke", "sirutka"] };
  const hay = ` ${words(text).join(" ")} `;
  return lists
    .filter((l) => [...l.kw].some((w) => counts.get(w) === 1 && [w, ...(alias[w] ?? [])].some((a) => hay.includes(` ${a} `) || hay.includes(` ${a}`))))
    .map((l) => l.id);
}

export const strategyStage: StageHandler = async (s) => {
  const { ctx, bundle, providers, opts, recordPrompt } = s;
  const target = opts.conceptId ? bundle.concepts.find((c) => c.id === opts.conceptId) : null;
  if (opts.conceptId && !target) throw new AppError("Koncept nije pronađen", 404);
  const count = target ? 1 : 3;
  const prompt = strategyPrompt(bundle.brand, bundle.campaign, bundle.products, bundle.sources, { count, avoid: target ? bundle.concepts.filter((c) => c.id !== target.id) : undefined });
  if (opts.instruction) prompt.user += `\n\nADDITIONAL INSTRUCTION FROM USER: ${opts.instruction}`;
  const promptId = await recordPrompt({ ...prompt, provider: providers.text.name, model: providers.text.model, conceptId: target?.id ?? null });
  const result = await providers.text.generate({ ...prompt, schema: StrategyOutput, mock: () => ({ concepts: target ? mockConcepts(s, 3).slice(target.order, target.order + 1) : mockConcepts(s, 3) }) });
  const concepts = result.data.concepts;
  if (concepts.length !== count) throw new AppError(`Model je vratio ${concepts.length} koncepata umjesto ${count}.`, 502, "invalid_output");
  if (!target && new Set(concepts.map((c) => c.funnelStage)).size < 3) s.warn("Koncepti ne pokrivaju tri različite funnel faze — razmotri regeneriranje.");
  const validProducts = new Set(bundle.products.map((p) => p.id));
  const now = nowIso();
  const rows: ContentConcept[] = concepts.map((c, i) => ({
    ...c,
    // trust the text over the model's id list: a concept about creatine must carry the creatine packshot
    productIds: (() => {
      const byText = matchProducts([c.title, c.hook, c.keyMessage, c.creativeConcept, c.visualConcept].join(" "), bundle.products);
      const byAi = c.productIds.filter((id) => validProducts.has(id));
      if (byText.length && byText.join() !== byAi.join()) s.warn(`Koncept „${c.title}”: proizvodi usklađeni s tekstom koncepta.`);
      return byText.length ? byText : byAi;
    })(),
    keyMessage: cleanCopy(c.keyMessage),
    claims: sanitizeClaims(c.claims, s),
    id: target?.id ?? newId(),
    campaignId: bundle.campaign.id,
    order: target?.order ?? i,
    status: "draft",
    approvedBy: null,
    approvedAt: null,
    // keep the calendar slot of the post being replaced
    scheduledAt: (target ?? bundle.concepts.find((x) => x.order === i))?.scheduledAt ?? null,
    origin: providers.text.mode,
    version: (target?.version ?? 0) + 1,
    createdAt: target?.createdAt ?? now,
    updatedAt: now,
  }));
  if (target) await ctx.repo.update("content_concepts", target.id, rows[0]);
  else {
    // full regeneration replaces all concepts (and their downstream content)
    for (const c of bundle.concepts) {
      await ctx.repo.removeWhere("carousel_slides", { conceptId: c.id });
      await ctx.repo.removeWhere("captions", { conceptId: c.id });
      await ctx.repo.remove("content_concepts", c.id);
    }
    await ctx.repo.insertMany("content_concepts", rows);
  }
  return { output: { promptId, conceptIds: rows.map((r) => r.id) }, mode: providers.text.mode, provider: providers.text.name, model: result.model };
};

/* ───────────── 5. Copywriting ───────────── */

export const copywritingStage: StageHandler = async (s) => {
  const { ctx, bundle, providers, opts, recordPrompt } = s;
  const targets = bundle.concepts.filter((c) => c.status !== "rejected" && (!opts.conceptId || c.id === opts.conceptId));
  if (!targets.length) throw new AppError("Nema koncepata za copywriting.", 422);
  const out: Record<string, { captionId: string; slides: AISlide[]; claims: Claim[]; promptId: string }> = {};
  let model = providers.text.model;
  for (const concept of targets) {
    const prompt = copyPrompt(bundle.brand, bundle.campaign, concept, bundle.products);
    if (opts.instruction) prompt.user += `\n\nADDITIONAL INSTRUCTION FROM USER: ${opts.instruction}`;
    const promptId = await recordPrompt({ ...prompt, provider: providers.text.name, model: providers.text.model, conceptId: concept.id });
    const result = await providers.text.generate({ ...prompt, schema: CopyOutput, mock: () => mockCopy(s, concept) });
    model = result.model;
    const copy = result.data;
    const n = copy.slides.length;
    if (concept.format === "carousel" && (n < 2 || n > 10)) throw new AppError(`Karusel mora imati 2–10 slajdova (dobiveno ${n}).`, 502, "invalid_output");
    if (n < 1) throw new AppError("Copy nema nijedan slajd.", 502, "invalid_output");
    const prev = bundle.captions.filter((c) => c.conceptId === concept.id).reduce((m, c) => Math.max(m, c.version), 0);
    const caption = await ctx.repo.insert("captions", {
      id: newId(),
      conceptId: concept.id,
      campaignId: bundle.campaign.id,
      version: prev + 1,
      text: cleanCopy(copy.caption),
      hashtags: copy.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")),
      altText: cleanCopy(copy.altText),
      origin: providers.text.mode,
      createdBy: providers.text.name,
      createdAt: nowIso(),
    });
    const claims = sanitizeClaims(copy.claims, s);
    await ctx.repo.update("content_concepts", concept.id, { claims, hashtags: copy.hashtags.length ? copy.hashtags : concept.hashtags, updatedAt: nowIso() });
    const slides = copy.slides.map((sl, i) => ({
      ...sl,
      kicker: cleanCopy(sl.kicker ?? ""),
      headline: cleanCopy(sl.headline ?? ""),
      body: cleanCopy(sl.body ?? ""),
      // the cover and product frames always carry the official packshot when the concept has a product
      useProduct: sl.useProduct || ((i === 0 || sl.layout === "product") && concept.productIds.length > 0),
    }));
    out[concept.id] = { captionId: caption.id, slides, claims, promptId };
  }
  return { output: { concepts: out }, mode: providers.text.mode, provider: providers.text.name, model };
};
