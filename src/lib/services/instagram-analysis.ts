import "server-only";
import { z } from "zod";
import { resolveTextProvider } from "@/lib/ai/providers";
import { withRetry } from "@/lib/ai/retry";

/**
 * Phase 01b — Instagram analysis from material the brand publishes itself (bio links, the posts shown on its
 * public link-in-bio page, captions) plus documented human visual notes. instagram.com is never scraped.
 * Every statement is labelled verified (literally in a caption/bio), observation (inferred from several posts)
 * or assumption, and the examples cite the post number and the link it points to.
 */

export const InstagramAnalysis = z.object({
  summary: z.string(),
  tone: z.string(),
  audience: z.string(),
  themes: z.array(z.string()).max(8),
  visualStyle: z.string(),
  colors: z.array(z.string()).max(6),
  productDisplay: z.string(),
  peopleDisplay: z.string(),
  formats: z.string(),
  captionPatterns: z.string(),
  hashtags: z.array(z.string()).max(10),
  examples: z.array(z.object({ post: z.number().int(), observation: z.string(), link: z.string() })).max(8),
  facts: z.array(z.object({ text: z.string(), kind: z.enum(["verified", "observation", "assumption"]), source: z.string() })).max(14),
  fitWithPlannedPosts: z.string(),
  unavailable: z.array(z.string()).max(5),
});
export type InstagramAnalysis = z.infer<typeof InstagramAnalysis>;

export async function analyzeInstagram(input: { brandName: string; handle: string; notes: string; plannedPosts?: string }) {
  const provider = resolveTextProvider();
  const t0 = Date.now();
  const { value } = await withRetry(
    () =>
      provider.generate({
        templateId: "instagram_analysis",
        templateVersion: "1.1.0",
        system:
          "Ti si analitičar društvenih mreža. Analiziraš Instagram profil brenda ISKLJUČIVO iz danih materijala (bio, captioni objava s poveznicama, ljudska vizualna zapažanja). Ne izmišljaj objave, brojke ni pratitelje. Svaku tvrdnju označi: verified (doslovno piše u captionu/biu – navedi broj objave), observation (zaključak iz više objava ili iz ljudskih vizualnih zapažanja), assumption (nije u materijalu). Hrvatski, latinica, kratko i konkretno.",
        user: `BREND: ${input.brandName} · Instagram ${input.handle}\n\nMATERIJAL:\n${input.notes}\n\n${input.plannedPosts ? `NAŠE TRI PLANIRANE OBJAVE (za usporedbu):\n${input.plannedPosts}\n\n` : ""}Vrati JSON: summary (2 rečenice), tone, audience, themes (do 8), visualStyle, colors (do 6, opisno; hex samo ako je doslovno naveden u materijalu, inače bez hexa), productDisplay (kako prikazuju proizvode), peopleDisplay (kako prikazuju osobe), formats (reel/karusel/slika, udjeli opisno), captionPatterns (duljina, emojiji, CTA, kodovi popusta), hashtags (najčešći), examples (do 8: broj objave, što pokazuje, poveznica iz te objave), facts (do 14, s kind i source npr. "objava 7" ili "ljudska zapažanja"), fitWithPlannedPosts (2–4 rečenice: što naše objave preuzimaju od profila; OBAVEZNO iskreno usporedi prikaz osoba, formate (reel naspram naših) i promotivni ton te navedi je li razlika opravdana i što bi trebalo promijeniti), unavailable (što nije bilo dostupno, npr. pojedinačni instagram.com URL-ovi, metrike angažmana).`,
        schema: InstagramAnalysis,
        mock: () => ({
          summary: "MOCK: bez AI-ja — analiza nije izrađena.",
          tone: "", audience: "", themes: [], visualStyle: "", colors: [], productDisplay: "", peopleDisplay: "", formats: "", captionPatterns: "", hashtags: [],
          examples: [], facts: [], fitWithPlannedPosts: "", unavailable: ["AI provider nije dostupan"],
        }),
        maxTokens: 3500,
      }),
    { retries: 1 },
  );
  return { analysis: value.data, provider: provider.name, model: value.model, mode: provider.mode, ms: Date.now() - t0, template: "instagram_analysis@1.1.0" };
}
