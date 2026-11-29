/**
 * Output contracts for AI stages. Kept free of min/max constraints that JSON-schema
 * structured outputs may not enforce; cardinality rules are validated after parsing.
 */
import { z } from "zod";

export const AIStatement = z.object({
  text: z.string(),
  kind: z.enum(["verified_fact", "observation", "assumption", "recommendation"]),
  sourceIds: z.array(z.string()),
  confidence: z.enum(["high", "medium", "low"]),
});

export const BrandAnalysisOutput = z.object({
  positioning: z.array(AIStatement),
  toneOfVoice: z.array(AIStatement),
  targetAudience: z.array(AIStatement),
  visualIdentity: z.array(AIStatement),
  colorsAndTypography: z.array(AIStatement),
  contentCategories: z.array(AIStatement),
  competitiveContext: z.array(AIStatement),
  recommendations: z.array(AIStatement),
  limitations: z.array(z.string()),
});
export type BrandAnalysisOutput = z.infer<typeof BrandAnalysisOutput>;

export const AIClaim = z.object({
  text: z.string(),
  type: z.enum(["nutrition", "product", "health", "performance", "price", "usage", "general"]),
  sourceIds: z.array(z.string()),
  productId: z.string().nullable(),
});

export const AIConcept = z.object({
  title: z.string(),
  marketingObjective: z.string(),
  targetAudience: z.string(),
  funnelStage: z.enum(["awareness", "consideration", "conversion", "retention", "engagement"]),
  creativeConcept: z.string(),
  /** 1–2 sentences: why this approach fits THIS brand (tone, pillars, audience, Instagram style) */
  brandFit: z.string().default(""),
  hook: z.string(),
  keyMessage: z.string(),
  format: z.enum(["single", "carousel", "story"]),
  cta: z.string(),
  hashtags: z.array(z.string()),
  kpi: z.string(),
  visualConcept: z.string(),
  productIds: z.array(z.string()),
  claims: z.array(AIClaim),
});
export type AIConcept = z.infer<typeof AIConcept>;

export const StrategyOutput = z.object({ concepts: z.array(AIConcept) });
export type StrategyOutput = z.infer<typeof StrategyOutput>;

export const AISlide = z.object({
  layout: z.enum(["hero", "statement", "checklist", "product", "cta"]),
  kicker: z.string(),
  headline: z.string(),
  body: z.string(),
  ctaText: z.string(),
  useProduct: z.boolean(),
});
export type AISlide = z.infer<typeof AISlide>;

export const CopyOutput = z.object({
  caption: z.string(),
  hashtags: z.array(z.string()),
  altText: z.string(),
  slides: z.array(AISlide),
  claims: z.array(AIClaim),
});
export type CopyOutput = z.infer<typeof CopyOutput>;

export const AIQAOutput = z.object({
  issues: z.array(
    z.object({
      category: z.enum(["spelling", "readability", "brand_consistency", "claims", "cta"]),
      severity: z.enum(["critical", "major", "minor"]),
      text: z.string(),
      suggestion: z.string(),
    }),
  ),
});
export type AIQAOutput = z.infer<typeof AIQAOutput>;
