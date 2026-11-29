import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { resolveTextProvider } from "@/lib/ai/providers";
import { withRetry } from "@/lib/ai/retry";
import { cleanCopy } from "@/lib/ai/stages/content";
import { getCampaignOwned, getBrandOwned } from "@/lib/services/bundle";
import { AppError } from "@/lib/util/errors";

export const maxDuration = 120;

const PRESETS: Record<string, string> = {
  shorter: "Skrati tekst za otprilike 40 % zadržavajući ključnu poruku i CTA.",
  energetic: "Učini tekst energičnijim i izravnijim (aktivni glagoli, kraće rečenice), bez pretjerivanja i bez novih tvrdnji.",
  emotional: "Dodaj toplinu i osobni ton (obraćanje publici u 2. licu), bez novih činjeničnih tvrdnji.",
  hook: "Prepiši prvu rečenicu u snažniji hook koji zaustavlja skrolanje; ostatak zadrži.",
  fix: "Samo ispravi pravopis, gramatiku i interpunkciju hrvatskog jezika; ne mijenjaj značenje ni stil.",
  formal: "Učini ton profesionalnijim i smirenijim, bez žargona.",
};

const Input = z.object({
  campaignId: z.string().min(1),
  field: z.enum(["caption", "headline", "body", "kicker", "cta", "alt"]),
  text: z.string().min(1).max(4000),
  preset: z.string().optional(),
  instruction: z.string().max(500).optional(),
});

const Output = z.object({ text: z.string().min(1), note: z.string().default("") });

const LIMITS: Record<string, string> = {
  caption: "400–1200 znakova, može imati prijelome redaka, završava CTA-om, najviše 3 emojija",
  headline: "najviše 8 riječi",
  body: "najviše 220 znakova",
  kicker: "2–5 riječi",
  cta: "2–4 riječi, glagol na početku",
  alt: "činjenični opis slike za čitače zaslona, 1–2 rečenice",
};

/** AI writing assistant: returns a suggestion only — the user decides whether to apply it. */
export const POST = route(async (ctx, req) => {
  const input = Input.parse(await readJson(req));
  const task = input.instruction?.trim() || (input.preset ? PRESETS[input.preset] : "");
  if (!task) throw new AppError("Odaberi akciju ili upiši uputu.", 422);
  const campaign = await getCampaignOwned(ctx, input.campaignId);
  const brand = await getBrandOwned(ctx, campaign.brandId);
  const provider = resolveTextProvider({ fast: true });
  const system = [
    `Ti si senior hrvatski copywriter za brend ${brand.name}.`,
    `Ton brenda: ${brand.toneOfVoice || campaign.brief.tone || "jasan, prijateljski, stručan"}.`,
    brand.avoidWords.length ? `Nikad ne koristi izraze: ${brand.avoidWords.join(", ")}.` : "",
    "Ne dodaji nove činjenice, brojeve, cijene ni zdravstvene tvrdnje koje nisu u izvornom tekstu.",
    "Ne spominji izvore, ID-eve ni ograničenja zadatka. Piši isključivo latinicom na hrvatskom.",
  ]
    .filter(Boolean)
    .join("\n");
  const user = `POLJE: ${input.field} (${LIMITS[input.field]})\nZADATAK: ${task}\n\nIZVORNI TEKST:\n${input.text}\n\nVrati prerađeni tekst u polju "text" i kratko (1 rečenica) što je promijenjeno u polju "note".`;
  const t0 = Date.now();
  const { value } = await withRetry(
    () =>
      provider.generate({
        templateId: "copy_assistant",
        templateVersion: "1.0.0",
        system,
        user,
        schema: Output,
        mock: () => ({ text: input.preset === "shorter" ? input.text.slice(0, Math.max(20, Math.round(input.text.length * 0.6))) : input.text, note: "MOCK: AI provider nije dostupan." }),
        maxTokens: 1500,
      }),
    { retries: 1 },
  );
  return { text: cleanCopy(value.data.text), note: value.data.note, provider: provider.name, model: value.model, mode: provider.mode, ms: Date.now() - t0 };
});
