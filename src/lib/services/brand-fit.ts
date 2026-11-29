import "server-only";
import { z } from "zod";
import type { AppContext } from "@/lib/context";
import { resolveTextProvider } from "@/lib/ai/providers";
import { withRetry } from "@/lib/ai/retry";
import { cleanCopy } from "@/lib/ai/stages/content";
import { loadCampaignBundle } from "./bundle";

/**
 * "Ukratko obrazloži zašto taj pristup odgovara brendu" — fills concept.brandFit where it is empty
 * (campaigns planned with strategy template < 2.2.0). Planning text only: content, approvals and
 * stage status are not touched.
 */
export async function ensureBrandFit(ctx: AppContext, campaignId: string) {
  const b = await loadCampaignBundle(ctx, campaignId);
  const intel = b.brand.intelligence as unknown as Record<string, unknown> | null;
  const brandLines = [
    `Brend: ${b.brand.name} (${b.brand.website}, ${b.brand.instagramHandle})`,
    `Publika: ${b.brand.targetAudience}`,
    `Ton: ${b.brand.toneOfVoice}`,
    intel ? `Analiza brenda: ${JSON.stringify(intel).slice(0, 2500)}` : "",
  ].filter(Boolean);
  const provider = resolveTextProvider({ fast: true });
  const out: { conceptId: string; title: string; brandFit: string; provider: string; generated: boolean }[] = [];
  for (const c of [...b.concepts].sort((x, y) => x.order - y.order)) {
    if ((c.brandFit ?? "").trim()) {
      out.push({ conceptId: c.id, title: c.title, brandFit: c.brandFit, provider: "strategy", generated: false });
      continue;
    }
    const { value } = await withRetry(
      () =>
        provider.generate({
          templateId: "brand_fit",
          templateVersion: "1.0.0",
          system: "Ti si strateg za Instagram sadržaj. Pišeš kratko, konkretno i samo na temelju danih podataka (bez novih činjenica). Hrvatski, latinica.",
          user: `${brandLines.join("\n")}\n\nOBJAVA ${c.order + 1}: „${c.title}” · format ${c.format} · cilj: ${c.marketingObjective} · koncept: ${c.creativeConcept} · ključna poruka: ${c.keyMessage}\n\nU 1–2 rečenice objasni zašto ovaj pristup odgovara upravo ovom brendu (ton, teme, publika, način prikaza proizvoda). Vrati {"brandFit": "..."}.`,
          schema: z.object({ brandFit: z.string().min(20).max(600) }),
          mock: () => ({ brandFit: "MOCK: bez AI-ja — pristup slijedi ton i teme brenda iz analize." }),
          maxTokens: 400,
        }),
      { retries: 1 },
    );
    const text = cleanCopy(value.data.brandFit);
    await ctx.repo.update("content_concepts", c.id, { brandFit: text });
    out.push({ conceptId: c.id, title: c.title, brandFit: text, provider: `${provider.name} · ${value.model}`, generated: true });
  }
  return out;
}
