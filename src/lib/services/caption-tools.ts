import "server-only";
import { z } from "zod";
import type { AppContext } from "@/lib/context";
import { resolveTextProvider } from "@/lib/ai/providers";
import { withRetry } from "@/lib/ai/retry";
import { cleanCopy } from "@/lib/ai/stages/content";
import { AppError } from "@/lib/util/errors";
import { loadCampaignBundle } from "./bundle";

/**
 * AI tools for one post's caption: A/B variants, translation and hashtag research.
 * They only SUGGEST — nothing is saved until the user applies a suggestion and saves a version.
 * Hashtag sizes are the model's estimate: no live Instagram volume data is used (stated in the UI).
 */

export const LANGS = { en: "engleski", de: "njemački", sl: "slovenski", it: "talijanski", sr: "srpski (latinica)" } as const;
export type Lang = keyof typeof LANGS;

export const ToolInput = z.discriminatedUnion("tool", [
  z.object({ tool: z.literal("variants"), conceptId: z.string().min(1), text: z.string().max(4000).default("") }),
  z.object({ tool: z.literal("translate"), conceptId: z.string().min(1), text: z.string().min(1).max(4000), lang: z.enum(Object.keys(LANGS) as [Lang, ...Lang[]]) }),
  z.object({ tool: z.literal("hashtags"), conceptId: z.string().min(1), text: z.string().max(4000).default("") }),
]);

const Variants = z.object({
  variants: z
    .array(z.object({ angle: z.string().min(1), hook: z.string().min(1), caption: z.string().min(20) }))
    .min(2)
    .max(3),
});
const Translation = z.object({ text: z.string().min(1), note: z.string().default("") });
const Hashtags = z.object({
  broad: z.array(z.string()).default([]),
  niche: z.array(z.string()).default([]),
  local: z.array(z.string()).default([]),
  note: z.string().default(""),
});

/** "#Tag", no spaces/punctuation, deduped case-insensitively. */
export function normalizeTags(list: string[], max = 12) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const t = `#${raw.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "")}`;
    if (t.length < 3 || t.length > 40 || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

export async function runCaptionTool(ctx: AppContext, raw: unknown) {
  const input = ToolInput.parse(raw);
  const concept = await ctx.repo.get("content_concepts", input.conceptId);
  if (!concept) throw new AppError("Objava nije pronađena", 404);
  const b = await loadCampaignBundle(ctx, concept.campaignId); // ownership check
  const cap = b.latestCaptions.get(concept.id);
  const text = (input.text || cap?.text || "").trim();
  const provider = resolveTextProvider({ fast: true });
  const brandRules = [
    `Brend: ${b.brand.name}. Ton: ${b.brand.toneOfVoice || b.campaign.brief.tone || "jasan, prijateljski, stručan"}.`,
    b.brand.avoidWords.length ? `Nikad ne koristi: ${b.brand.avoidWords.join(", ")}.` : "",
    "Ne dodaji nove činjenice, brojeve, cijene ni zdravstvene tvrdnje koje nisu u izvornom tekstu ili konceptu.",
    "Ne spominji izvore, ID-eve ni upute zadatka.",
  ]
    .filter(Boolean)
    .join("\n");
  const conceptLine = `OBJAVA: „${concept.title}” · cilj: ${concept.marketingObjective} · publika: ${concept.targetAudience} · ključna poruka: ${concept.keyMessage} · CTA: ${concept.cta}`;
  const t0 = Date.now();
  const meta = () => ({ provider: provider.name, mode: provider.mode, ms: Date.now() - t0 });

  if (input.tool === "variants") {
    const { value } = await withRetry(
      () =>
        provider.generate({
          templateId: "caption_variants",
          templateVersion: "1.0.0",
          system: `Ti si senior hrvatski copywriter za Instagram.\n${brandRules}\nPiši isključivo latinicom na hrvatskom.`,
          user: `${conceptLine}\n\nTRENUTNI CAPTION:\n${text || "(nema)"}\n\nNapiši 3 RAZLIČITE varijante captiona za A/B test, svaka s drugim pristupom (npr. pitanje publici, korist/rezultat, kratko i izravno). Ne dodaji nove tvrdnje (npr. kada uzimati, učinke). Svaka 300–900 znakova, prva rečenica je hook, završava CTA-om, najviše 2 emojija. Za svaku vrati "angle" (2–4 riječi), "hook" (prva rečenica) i "caption" (cijeli tekst).`,
          schema: Variants,
          mock: () => ({
            variants: [
              { angle: "Pitanje publici", hook: "Kako ti izgleda rutina?", caption: `Kako ti izgleda rutina? ${text.slice(0, 300) || concept.keyMessage} ${concept.cta}` },
              { angle: "Korist", hook: concept.hook || concept.title, caption: `${concept.hook || concept.title}. ${concept.keyMessage}. ${concept.cta}` },
              { angle: "Kratko i izravno", hook: concept.title, caption: `${concept.title}. ${concept.cta}` },
            ],
          }),
          maxTokens: 2500,
        }),
      { retries: 1 },
    );
    return { variants: value.data.variants.map((v) => ({ ...v, caption: cleanCopy(v.caption), hook: cleanCopy(v.hook) })), ...meta() };
  }

  if (input.tool === "translate") {
    const { value } = await withRetry(
      () =>
        provider.generate({
          templateId: "caption_translate",
          templateVersion: "1.0.0",
          system: `Ti si profesionalni prevoditelj i copywriter za Instagram.\n${brandRules}\nPrevodi prirodno (lokalizacija, ne doslovno), zadrži prijelome redaka, emojije i CTA. Nazive proizvoda i brenda ne prevodi.`,
          user: `Prevedi na jezik: ${LANGS[input.lang]}.\n\nTEKST:\n${input.text}\n\nVrati "text" (prijevod) i "note" (1 kratka rečenica na hrvatskom: što je prilagođeno).`,
          schema: Translation,
          mock: () => ({ text: input.text, note: "MOCK: AI provider nije dostupan — tekst nije preveden." }),
          maxTokens: 2000,
        }),
      { retries: 1 },
    );
    return { text: value.data.text.trim(), note: value.data.note, lang: input.lang, ...meta() };
  }

  // hashtags
  const { value } = await withRetry(
    () =>
      provider.generate({
        templateId: "caption_hashtags",
        templateVersion: "1.0.0",
        system: `Ti si stručnjak za Instagram rast na tržištu ${b.brand.market || "Hrvatska"}.\n${brandRules}`,
        user: `${conceptLine}\nPROIZVOD OBJAVE: ${b.allProducts.filter((p) => concept.productIds.includes(p.id)).map((p) => p.name).join(", ") || "—"}\nCAPTION: ${text.slice(0, 1200) || "—"}\n\nPredloži hashtagove u 3 skupine: "broad" (5 širokih, popularnih), "niche" (6 specifičnih za temu objave), "local" (3 lokalna za tržište). Svaki hashtag mora odgovarati temi OVE objave i proizvodu iz nje (ne spominji druge proizvode). Samo stvarni, uobičajeni hashtagovi koje ljudi koriste. Bez izmišljenih složenica. Bez razmaka, bez brendiranih hashtagova brenda. "note": 1 rečenica savjeta na hrvatskom.`,
        schema: Hashtags,
        mock: () => ({ broad: ["#fitness", "#zdravlje", "#trening"], niche: concept.hashtags, local: ["#hrvatska", "#zagreb"], note: "MOCK: AI provider nije dostupan." }),
        maxTokens: 900,
      }),
    { retries: 1 },
  );
  const branded = normalizeTags(b.brand.brandHashtags, 4);
  const taken = new Set(branded.map((t) => t.toLowerCase()));
  // brand-name tags belong only in the "branded" group; avoid-words never appear
  const brandKey = b.brand.name.toLowerCase().split(/\s+/)[0].replace(/[^\p{L}\p{N}]/gu, "");
  const avoid = b.brand.avoidWords.map((w) => w.toLowerCase().replace(/\s+/g, "")).filter(Boolean);
  const allowed = (t: string) => {
    const low = t.toLowerCase();
    return !(brandKey.length >= 3 && low.includes(brandKey)) && !avoid.some((w) => low.includes(w));
  };
  const clean = (l: string[], n: number) => normalizeTags(l, n + 4).filter((t) => allowed(t) && !taken.has(t.toLowerCase()) && (taken.add(t.toLowerCase()), true)).slice(0, n);
  return {
    groups: [
      { key: "branded", label: "Brendirani", tags: branded },
      { key: "niche", label: "Nišni (tema objave)", tags: clean(value.data.niche, 6) },
      { key: "broad", label: "Široki", tags: clean(value.data.broad, 5) },
      { key: "local", label: "Lokalni", tags: clean(value.data.local, 3) },
    ],
    note: value.data.note,
    ...meta(),
  };
}
