import type { AppContext } from "@/lib/context";
import type { RunMode, StageKey } from "@/lib/domain/schemas";
import type { CampaignBundle } from "@/lib/services/bundle";
import type { Providers } from "@/lib/ai/providers";

export type StageOptions = {
  /** regenerate only this concept (strategy, copywriting, image_generation, carousel) */
  conceptId?: string;
  /** regenerate only this slide's background (image_generation) */
  slideId?: string;
  /** re-fetch sources even if fetched recently */
  force?: boolean;
  /** free-form extra instruction from the user (e.g. "više edukativno") */
  instruction?: string;
};

export type StageContext = {
  ctx: AppContext;
  bundle: CampaignBundle;
  providers: Providers;
  opts: StageOptions;
  runId: string;
  /** Persist a rendered prompt; returns its id. */
  recordPrompt: (p: { templateId: string; templateVersion: string; system: string; user: string; conceptId?: string | null; slideId?: string | null; provider: string; model: string }) => Promise<string>;
  warn: (msg: string) => void;
};

export type StageResult = { output: unknown; mode: RunMode; provider: string; model: string };

export type StageHandler = (s: StageContext) => Promise<StageResult>;

export const STAGE_META: Record<StageKey, { label: string; description: string; dependsOn: StageKey[]; ai: "text" | "image" | "none" }> = {
  briefing: { label: "Brand briefing", description: "Validacija briefa i obaveznih polja.", dependsOn: [], ai: "none" },
  brand_research: { label: "Brand research", description: "Dohvat izvora i AI analiza brenda uz citiranje izvora.", dependsOn: ["briefing"], ai: "text" },
  product_research: { label: "Product research", description: "Deterministička ekstrakcija podataka sa službenih stranica proizvoda.", dependsOn: ["briefing"], ai: "none" },
  strategy: { label: "Content strategy", description: "Tri različita koncepta s ciljem, funnelom, hookom, CTA-om i KPI-jem.", dependsOn: ["brand_research", "product_research"], ai: "text" },
  copywriting: { label: "AI copywriting", description: "Caption, hashtagovi, alt tekst i copy po slajdu.", dependsOn: ["strategy"], ai: "text" },
  image_generation: { label: "AI image generation", description: "Pozadine/scene bez proizvoda i teksta.", dependsOn: ["strategy"], ai: "image" },
  carousel: { label: "Carousel generation", description: "Slaganje slajdova: pozadina + službeni packshot + tipografija.", dependsOn: ["copywriting", "image_generation"], ai: "none" },
  brand_consistency: { label: "Brand consistency", description: "Paleta, hashtagovi, zabranjeni izrazi, logo, dosljednost stila.", dependsOn: ["carousel"], ai: "none" },
  qa: { label: "Quality assurance", description: "Tvrdnje, deklaracija, pravopis, kontrast, margine, dimenzije, CTA.", dependsOn: ["carousel"], ai: "text" },
  export: { label: "Export & delivery", description: "PNG/JPG, PDF izvještaj, JSON, captioni, promptovi, ZIP.", dependsOn: ["qa"], ai: "none" },
};
