/**
 * Versioned prompt templates. Every rendered prompt is persisted in the `prompts`
 * table with its template id + version so a run can be reproduced and audited.
 */
import type { Brand, Campaign, ContentConcept, Product, Source } from "@/lib/domain/schemas";

export const TEMPLATE_VERSION = "2.2.0";

const GUARDRAILS = `NON-NEGOTIABLE RULES
- Use ONLY the information supplied in this message. Do not use prior knowledge about the brand or its products as fact.
- Never invent nutrition values, ingredients, dosages, prices, certifications, test results, reviews, testimonials or performance/health outcomes.
- Every factual statement must cite the ids of the supplied sources that support it (sourceIds). If no supplied source supports it, it is not a fact: label it "assumption" or leave it out.
- If a source is marked unavailable/blocked, say so in limitations. Never claim to have seen content you were not given (e.g. an Instagram feed).
- Colours and typography may be reported as verified only if a supplied source literally states them (e.g. a theme-color meta tag). Never infer a brand book from a logo.
- Health claims must follow EU Regulation 1924/2006 spirit: no disease, cure, guaranteed-result or weight-loss promises.
- Write all user-facing copy in Croatian (hr-HR) with correct diacritics (č, ć, š, ž, đ).`;

export function sourceBlock(sources: Source[]) {
  return sources
    .map(
      (s) =>
        `<source id="${s.id}" kind="${s.kind}" status="${s.fetchStatus}" url="${s.url}"${s.fetchedAt ? ` fetchedAt="${s.fetchedAt}"` : ""}>\n${s.fetchStatus === "fetched" ? s.excerpt.slice(0, 6000) : `NOT AVAILABLE: ${s.error || "not fetched"}`}\n</source>`,
    )
    .join("\n");
}

/** "100% Kreatin - GymBeam" → "100% Kreatin": copy names the product, the brand is already on every slide. */
export const displayName = (name: string) => name.replace(/\s*[–—|-]\s*GymBeam\b.*$/i, "").replace(/\s*\|.*$/, "").trim() || name;

export function productBlock(products: Product[]) {
  return products
    .map((p) => {
      const facts = p.facts
        .filter((f) => !f.key.startsWith("faq_") || f.value.length < 700)
        .slice(0, 60)
        .map((f) => `  - [${f.key}] ${f.label}: ${f.value} (sourceId=${f.sourceId}; ${f.locator})`)
        .join("\n");
      const nutrition = p.nutrition.map((n) => `  - ${n.nutrient}: 100 g ${n.per100g || "–"} | porcija ${n.perServing || "–"} | dnevna doza ${n.perDailyDose || "–"}`).join("\n");
      const conflicts = p.conflicts.map((c) => `  - CONFLICT ${c.label}: ${c.values.map((v) => `${v.value} (${v.locator})`).join(" vs ")} → do NOT state this number`).join("\n");
      return `<product id="${p.id}" name="${displayName(p.name)}" variant="${p.selectedVariantName}" sku="${p.selectedVariantSku}" sources="${p.sourceIds.join(",")}">
Serving size: ${p.servingSize || "unknown"}
Usage: ${p.usage || "unknown"}
Composition: ${p.composition || "unknown"}
Nutrition scope: ${p.nutritionScope || "unknown"}
Nutrition:\n${nutrition || "  (none)"}
Facts:\n${facts || "  (none)"}
Conflicts:\n${conflicts || "  (none)"}
</product>`;
    })
    .join("\n");
}

function briefBlock(brand: Brand, campaign: Campaign) {
  const b = campaign.brief;
  return `<brief>
Brand: ${brand.name} (${brand.instagramHandle || "no handle"}) — ${brand.website || "no website"}
Market / language: ${b.market || brand.market} / ${brand.language}
Campaign: ${campaign.name}
Objective: ${b.objective}
Audience: ${b.audience || brand.targetAudience}
Audience insight: ${b.insight}
Tone of voice (from user): ${b.tone || brand.toneOfVoice}
Constraints: ${b.constraints}
Words to avoid: ${brand.avoidWords.join(", ") || "none"}
Brand hashtags: ${brand.brandHashtags.join(" ") || "none"}
Formats: ${b.formats.join(", ")}
</brief>`;
}

export function brandResearchPrompt(brand: Brand, campaign: Campaign, sources: Source[]) {
  return {
    templateId: "brand_research",
    templateVersion: TEMPLATE_VERSION,
    system: `You are a senior brand strategist doing evidence-based brand research for social content production.\n${GUARDRAILS}`,
    user: `${briefBlock(brand, campaign)}

SOURCES (only these exist):
${sourceBlock(sources)}

TASK
Produce a brand intelligence profile. For each section return statements classified as:
- verified_fact: literally supported by a fetched source (cite sourceIds),
- observation: a pattern you can point to in a fetched source (cite sourceIds),
- assumption: plausible but not supported by sources (sourceIds may be empty),
- recommendation: your advice for the campaign.
Sections: positioning, toneOfVoice, targetAudience, visualIdentity, colorsAndTypography, contentCategories, competitiveContext, recommendations.
In limitations list every source that was unavailable and what could therefore not be analysed. Write statements in Croatian.`,
  };
}

export function strategyPrompt(brand: Brand, campaign: Campaign, products: Product[], sources: Source[], opts: { count: number; avoid?: ContentConcept[] }) {
  const intel = brand.intelligence
    ? Object.entries(brand.intelligence)
        .filter(([, v]) => Array.isArray(v))
        .map(([k, v]) => `${k}: ${(v as { text: string; kind: string }[]).map((s) => `[${s.kind}] ${s.text}`).join(" | ")}`)
        .join("\n")
    : "(no brand intelligence yet)";
  return {
    templateId: "content_strategy",
    templateVersion: TEMPLATE_VERSION,
    system: `You are a performance-minded creative director for global fitness and sports-nutrition brands.\n${GUARDRAILS}`,
    user: `${briefBlock(brand, campaign)}

BRAND INTELLIGENCE
${intel}

PRODUCTS
${productBlock(products)}

SOURCES
${sources.map((s) => `- ${s.id}: ${s.kind} ${s.url} (${s.fetchStatus})`).join("\n")}

TASK
Create exactly ${opts.count} distinct Instagram content concept(s). Each must have a different funnel role and creative idea.
${opts.avoid?.length ? `Must be clearly different from these existing concepts: ${opts.avoid.map((c) => `"${c.title}" (${c.funnelStage})`).join(", ")}.` : ""}
For each concept: title, marketingObjective, targetAudience, funnelStage, creativeConcept, brandFit (1–2 sentences in Croatian: why this approach fits THIS brand — refer to its tone, content pillars, audience and Instagram style from the analysis), hook (max ~8 words, on-image headline), keyMessage, format (single|carousel|story), cta, hashtags (include brand hashtags), kpi (a measurable metric, framed as a hypothesis, no invented benchmarks), visualConcept (art direction; product packaging is composited from the official packshot, never redrawn), productIds (from PRODUCTS), claims (every factual statement used, with sourceIds; nutrition claims only from non-conflicting values).`,
  };
}

export const COPY_RULES = `PRAVILA ZA JAVNI TEKST (caption, slajdovi, alt): piši kao brend publici. NIKAD ne spominji izvore, ID-eve, ograničenja zadatka, što 'nije navedeno' ili 'nije potvrđeno' — ako podatak nemaš, jednostavno ga ne spominji. Koristi točan naziv proizvoda kako ga piše službena stranica.`;

export function copyPrompt(brand: Brand, campaign: Campaign, concept: ContentConcept, products: Product[]) {
  const used = products.filter((p) => concept.productIds.includes(p.id));
  return {
    templateId: "copywriting",
    templateVersion: TEMPLATE_VERSION,
    system: `You are a senior Croatian social-media copywriter for a sports-nutrition brand. Your copy is clear, confident, human, never hype.\n${GUARDRAILS}\n${COPY_RULES}`,
    user: `${briefBlock(brand, campaign)}

CONCEPT
Title: ${concept.title}
Funnel: ${concept.funnelStage} | Format: ${concept.format}
Creative concept: ${concept.creativeConcept}
Hook: ${concept.hook}
Key message: ${concept.keyMessage}
CTA: ${concept.cta}
Visual concept: ${concept.visualConcept}

PRODUCTS
${productBlock(used)}

TASK
Write the post:
- caption (Croatian, 400–900 characters, line breaks allowed, ends with the CTA, max 3 emoji),
- hashtags (5–8, include brand hashtags),
- altText (describe the visual factually for screen readers),
- slides: ${concept.format === "carousel" ? "4–6 slides; first = hook (layout hero), last = CTA (layout cta, ctaText filled)" : concept.format === "story" ? "1–3 story frames" : "exactly 1 slide (layout hero)"}.
  layouts: hero | statement | checklist (body = one item per line, max 5) | product (shows official packshot; body = verified facts only) | cta.
  headline ≤ 8 words; body ≤ 220 characters; set useProduct=true where the official packshot should appear.
- claims: every factual statement in caption or slides, with sourceIds. Do not state any value listed under Conflicts.`,
  };
}

/** Human colour name for an accent hex, so image models get the brand colour right. */
export function colorName(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "lime green";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (d < 0.08) return l > 0.8 ? "white" : l < 0.2 ? "black" : "neutral grey";
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const names: [number, string][] = [[15, "red"], [40, "orange"], [65, "yellow"], [90, "lime green"], [160, "green"], [195, "teal"], [250, "blue"], [290, "purple"], [335, "magenta"], [360, "red"]];
  const base = names.find(([lim]) => h < lim)![1];
  return `${l > 0.65 ? "light " : l < 0.3 ? "deep " : "vivid "}${base} (${hex.toLowerCase()})`;
}

export function imagePrompt(brand: Brand, campaign: Campaign, concept: ContentConcept, style: string, format: string) {
  const accent = colorName(brand.palette.accent);
  const styleText: Record<string, string> = {
    "editorial-dark": `deep charcoal/near-black environment, restrained ${accent} light accents, cinematic low-key lighting, premium sports-tech editorial`,
    "lime-pop": `bold flat ${accent} environment with soft shadows, high-energy graphic minimalism`,
    "mono-minimal": "warm off-white studio, soft daylight, minimal Scandinavian sports aesthetic",
  };
  return {
    templateId: "image_background",
    templateVersion: TEMPLATE_VERSION,
    system: "",
    user: `Photorealistic background scene for an Instagram ${format} post for ${brand.name}.
Empty still-life scene, nobody present. Setting inspired by: ${concept.visualConcept || concept.creativeConcept} — show ONLY the environment and objects (e.g. dark gym interior with dumbbells and benches, kitchen counter with a glass of water, training mat, towel); remove any humans from that idea.
Art direction: ${styleText[style] ?? styleText["editorial-dark"]}. Indoor training or kitchen setting that fits sports nutrition (not landscapes, not outdoors). NO people, no faces, no hands, no bodies (keeps identity consistent across posts).
Composition: leave the lower 45% calm and uncluttered for typography, and a clear empty area in the upper right for a product layer.
STRICT: no people, no faces, no products, no packaging, no bottles, no tubs, no supplement containers, no logos, no brand marks, no text, no letters, no numbers, no watermarks.`,
  };
}

export function qaPrompt(brand: Brand, concept: ContentConcept, caption: string, slideTexts: string[]) {
  return {
    templateId: "qa_review",
    templateVersion: TEMPLATE_VERSION,
    system: `You are a meticulous Croatian proofreader and brand-safety reviewer. Report only real problems. You cannot approve factual claims — only flag them.`,
    user: `Brand: ${brand.name}. Tone: ${brand.toneOfVoice}. Avoid: ${brand.avoidWords.join(", ") || "none"}.
Concept: ${concept.title} — CTA: ${concept.cta}
CAPTION:
${caption}
SLIDES:
${slideTexts.map((t, i) => `${i + 1}. ${t}`).join("\n")}

List issues: spelling/grammar (Croatian), readability, brand tone, risky or unsupported claims, missing/weak CTA. Empty list if none.`,
  };
}
