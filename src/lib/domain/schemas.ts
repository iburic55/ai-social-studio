/**
 * Domain model for AI Social Studio.
 *
 * Every persisted entity has a Zod schema. The same schemas are used for:
 *  - validating API input,
 *  - validating rows read from storage,
 *  - typing the UI.
 * AI-facing output schemas live in `src/lib/ai/schemas.ts`.
 */
import { z } from "zod";

export const id = z.string().min(1);
const isoDate = z.string();

/* ───────────── Enums ───────────── */

export const STAGES = [
  "briefing",
  "brand_research",
  "product_research",
  "strategy",
  "copywriting",
  "image_generation",
  "carousel",
  "brand_consistency",
  "qa",
  "export",
] as const;
export const StageKey = z.enum(STAGES);
export type StageKey = z.infer<typeof StageKey>;

export const StageStatus = z.enum(["idle", "running", "done", "failed", "approved", "stale"]);
export type StageStatus = z.infer<typeof StageStatus>;

export const RunMode = z.enum(["live", "mock", "demo", "deterministic"]);
export type RunMode = z.infer<typeof RunMode>;

export const FORMATS = {
  feed: { width: 1080, height: 1350, label: "Feed portrait 4:5" },
  square: { width: 1080, height: 1080, label: "Square 1:1" },
  story: { width: 1080, height: 1920, label: "Story 9:16" },
} as const;
export const FormatKey = z.enum(["feed", "square", "story"]);
export type FormatKey = z.infer<typeof FormatKey>;

export const QAStatus = z.enum(["PASS", "FAIL", "HUMAN_REVIEW"]);
export type QAStatus = z.infer<typeof QAStatus>;
export const Severity = z.enum(["critical", "major", "minor"]);
export type Severity = z.infer<typeof Severity>;

export const StatementKind = z.enum(["verified_fact", "observation", "assumption", "recommendation"]);
export type StatementKind = z.infer<typeof StatementKind>;

/* ───────────── Users ───────────── */

export const User = z.object({
  id,
  email: z.string(),
  name: z.string().default(""),
  role: z.enum(["owner", "editor", "reviewer"]).default("owner"),
  createdAt: isoDate,
});
export type User = z.infer<typeof User>;

/* ───────────── Brand ───────────── */

export const Statement = z.object({
  text: z.string(),
  kind: StatementKind,
  sourceIds: z.array(z.string()).default([]),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
});
export type Statement = z.infer<typeof Statement>;

export const BrandIntelligence = z.object({
  positioning: z.array(Statement).default([]),
  toneOfVoice: z.array(Statement).default([]),
  targetAudience: z.array(Statement).default([]),
  visualIdentity: z.array(Statement).default([]),
  colorsAndTypography: z.array(Statement).default([]),
  contentCategories: z.array(Statement).default([]),
  competitiveContext: z.array(Statement).default([]),
  recommendations: z.array(Statement).default([]),
  limitations: z.array(z.string()).default([]),
  generatedAt: isoDate,
  runId: z.string().optional(),
  mode: RunMode,
});
export type BrandIntelligence = z.infer<typeof BrandIntelligence>;

export const Brand = z.object({
  id,
  ownerId: id,
  name: z.string().min(1),
  instagramHandle: z.string().default(""),
  website: z.string().default(""),
  market: z.string().default("Hrvatska"),
  language: z.string().default("hr"),
  targetAudience: z.string().default(""),
  productsText: z.string().default(""),
  campaignGoal: z.string().default(""),
  toneOfVoice: z.string().default(""),
  competitors: z.array(z.string()).default([]),
  visualReferences: z.array(z.string()).default([]),
  avoidWords: z.array(z.string()).default([]),
  brandHashtags: z.array(z.string()).default([]),
  palette: z
    .object({
      background: z.string().default("#0B0D0C"),
      surface: z.string().default("#16191A"),
      accent: z.string().default("#C6F432"),
      text: z.string().default("#FFFFFF"),
      muted: z.string().default("#A3A9A6"),
      confirmedBySource: z.boolean().default(false),
    })
    .default({
      background: "#0B0D0C",
      surface: "#16191A",
      accent: "#C6F432",
      text: "#FFFFFF",
      muted: "#A3A9A6",
      confirmedBySource: false,
    }),
  intelligence: BrandIntelligence.nullable().default(null),
  isDemo: z.boolean().default(false),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type Brand = z.infer<typeof Brand>;

export const BrandInput = Brand.pick({
  name: true,
  instagramHandle: true,
  website: true,
  market: true,
  language: true,
  targetAudience: true,
  productsText: true,
  campaignGoal: true,
  toneOfVoice: true,
  competitors: true,
  visualReferences: true,
  avoidWords: true,
  brandHashtags: true,
}).partial({
  instagramHandle: true,
  website: true,
  market: true,
  language: true,
  targetAudience: true,
  productsText: true,
  campaignGoal: true,
  toneOfVoice: true,
  competitors: true,
  visualReferences: true,
  avoidWords: true,
  brandHashtags: true,
});
export type BrandInput = z.infer<typeof BrandInput>;

export const AssetKind = z.enum(["logo", "packshot", "photo", "document", "reference", "generated"]);
export type AssetKind = z.infer<typeof AssetKind>;

export const BrandAsset = z.object({
  id,
  brandId: id,
  productId: z.string().nullable().default(null),
  kind: AssetKind,
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  storagePath: z.string(),
  width: z.number().int().nullable().default(null),
  height: z.number().int().nullable().default(null),
  /** true only when the file comes from the brand's official source or the brand uploaded it as official */
  official: z.boolean().default(false),
  sourceUrl: z.string().nullable().default(null),
  sha256: z.string().default(""),
  notes: z.string().default(""),
  createdAt: isoDate,
});
export type BrandAsset = z.infer<typeof BrandAsset>;

/* ───────────── Sources ───────────── */

export const SourceKind = z.enum([
  "official_website",
  "product_page",
  "instagram",
  "faq",
  "competitor",
  "visual_reference",
  "upload",
  "other",
]);
export type SourceKind = z.infer<typeof SourceKind>;

export const Source = z.object({
  id,
  brandId: id,
  campaignId: z.string().nullable().default(null),
  url: z.string(),
  title: z.string().default(""),
  kind: SourceKind,
  fetchStatus: z.enum(["not_fetched", "fetched", "unavailable", "blocked", "manual"]).default("not_fetched"),
  httpStatus: z.number().int().nullable().default(null),
  fetchedAt: z.string().nullable().default(null),
  contentHash: z.string().default(""),
  excerpt: z.string().default(""),
  error: z.string().default(""),
  verification: z.enum(["verified", "needs_review", "hypothesis"]).default("needs_review"),
  createdAt: isoDate,
});
export type Source = z.infer<typeof Source>;

/* ───────────── Products ───────────── */

export const NutritionRow = z.object({
  nutrient: z.string(),
  per100g: z.string().default(""),
  perServing: z.string().default(""),
  perDailyDose: z.string().default(""),
  rdi: z.string().default(""),
});
export type NutritionRow = z.infer<typeof NutritionRow>;

export const ProductFact = z.object({
  key: z.string(),
  label: z.string(),
  value: z.string(),
  sourceId: z.string(),
  /** where in the source the value was found, e.g. "JSON-LD additionalProperty" */
  locator: z.string().default(""),
});
export type ProductFact = z.infer<typeof ProductFact>;

export const ProductConflict = z.object({
  key: z.string(),
  label: z.string(),
  values: z.array(z.object({ value: z.string(), sourceId: z.string(), locator: z.string() })),
  note: z.string().default(""),
});
export type ProductConflict = z.infer<typeof ProductConflict>;

export const Product = z.object({
  id,
  brandId: id,
  name: z.string(),
  url: z.string().default(""),
  sku: z.string().default(""),
  selectedVariantSku: z.string().default(""),
  selectedVariantName: z.string().default(""),
  ean: z.string().default(""),
  description: z.string().default(""),
  composition: z.string().default(""),
  usage: z.string().default(""),
  servingSize: z.string().default(""),
  nutrition: z.array(NutritionRow).default([]),
  nutritionScope: z.string().default(""),
  variants: z.array(z.object({ name: z.string(), sku: z.string(), price: z.number().nullable(), currency: z.string().default("EUR"), ean: z.string().default("") })).default([]),
  price: z
    .object({ amount: z.number(), currency: z.string(), checkedAt: isoDate, sourceId: z.string() })
    .nullable()
    .default(null),
  officialImageUrls: z.array(z.string()).default([]),
  facts: z.array(ProductFact).default([]),
  conflicts: z.array(ProductConflict).default([]),
  researchStatus: z.enum(["not_researched", "researched", "failed", "manual"]).default("not_researched"),
  researchedAt: z.string().nullable().default(null),
  sourceIds: z.array(z.string()).default([]),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type Product = z.infer<typeof Product>;

/* ───────────── Campaign ───────────── */

export const StageState = z.object({
  status: StageStatus.default("idle"),
  lastRunId: z.string().nullable().default(null),
  approvedBy: z.string().nullable().default(null),
  approvedAt: z.string().nullable().default(null),
  error: z.string().nullable().default(null),
  updatedAt: z.string().nullable().default(null),
});
export type StageState = z.infer<typeof StageState>;

export const CampaignBrief = z.object({
  objective: z.string().default(""),
  audience: z.string().default(""),
  market: z.string().default(""),
  insight: z.string().default(""),
  constraints: z.string().default(""),
  tone: z.string().default(""),
  formats: z.array(FormatKey).default(["feed"]),
  visualStyle: z.string().default("editorial-dark"),
  references: z.array(z.string()).default([]),
});
export type CampaignBrief = z.infer<typeof CampaignBrief>;

export const CampaignStatus = z.enum(["draft", "in_progress", "in_review", "ready_to_publish", "demo_ready"]);
export type CampaignStatus = z.infer<typeof CampaignStatus>;

export const Campaign = z.object({
  id,
  brandId: id,
  ownerId: id,
  name: z.string().min(1),
  brief: CampaignBrief,
  productIds: z.array(z.string()).default([]),
  status: CampaignStatus.default("draft"),
  stages: z.record(z.string(), StageState).default({}),
  isDemo: z.boolean().default(false),
  demoDisclaimer: z.string().default(""),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type Campaign = z.infer<typeof Campaign>;

export const CampaignInput = z.object({
  brandId: id,
  name: z.string().min(1, "Naziv kampanje je obavezan"),
  brief: CampaignBrief.partial().default({}),
  productIds: z.array(z.string()).default([]),
});
export type CampaignInput = z.infer<typeof CampaignInput>;

export const StageRun = z.object({
  id,
  campaignId: id,
  stage: StageKey,
  status: z.enum(["running", "succeeded", "failed"]),
  mode: RunMode,
  provider: z.string(),
  model: z.string().default(""),
  inputHash: z.string().default(""),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  error: z.string().default(""),
  attempts: z.number().int().default(1),
  promptIds: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
  startedAt: isoDate,
  finishedAt: z.string().nullable().default(null),
});
export type StageRun = z.infer<typeof StageRun>;

/* ───────────── Content ───────────── */

export const Claim = z.object({
  text: z.string(),
  type: z.enum(["nutrition", "product", "health", "performance", "price", "usage", "general"]),
  sourceIds: z.array(z.string()).default([]),
  productId: z.string().nullable().default(null),
});
export type Claim = z.infer<typeof Claim>;

export const FunnelStage = z.enum(["awareness", "consideration", "conversion", "retention", "engagement"]);

export const ContentConcept = z.object({
  id,
  campaignId: id,
  order: z.number().int(),
  title: z.string(),
  marketingObjective: z.string(),
  targetAudience: z.string(),
  funnelStage: FunnelStage,
  creativeConcept: z.string(),
  /** why this approach fits the brand (assignment: "ukratko obrazloži zašto taj pristup odgovara brendu") */
  brandFit: z.string().default(""),
  hook: z.string(),
  keyMessage: z.string(),
  format: z.enum(["single", "carousel", "story"]),
  cta: z.string(),
  hashtags: z.array(z.string()).default([]),
  kpi: z.string(),
  visualConcept: z.string().default(""),
  productIds: z.array(z.string()).default([]),
  claims: z.array(Claim).default([]),
  status: z.enum(["draft", "approved", "rejected"]).default("draft"),
  approvedBy: z.string().nullable().default(null),
  approvedAt: z.string().nullable().default(null),
  /** planned publish time (ISO) for the content calendar; null = not scheduled */
  scheduledAt: z.string().nullable().default(null),
  origin: RunMode,
  version: z.number().int().default(1),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type ContentConcept = z.infer<typeof ContentConcept>;

export const ConceptPatch = ContentConcept.pick({
  title: true,
  marketingObjective: true,
  targetAudience: true,
  funnelStage: true,
  creativeConcept: true,
  hook: true,
  keyMessage: true,
  format: true,
  cta: true,
  hashtags: true,
  kpi: true,
  visualConcept: true,
  productIds: true,
  claims: true,
}).partial();

export const Caption = z.object({
  id,
  conceptId: id,
  campaignId: id,
  version: z.number().int(),
  text: z.string(),
  hashtags: z.array(z.string()).default([]),
  altText: z.string().default(""),
  origin: z.enum(["live", "mock", "demo", "human", "deterministic"]),
  createdBy: z.string().default(""),
  createdAt: isoDate,
});
export type Caption = z.infer<typeof Caption>;

export const SlideLayout = z.enum(["hero", "statement", "checklist", "product", "cta"]);
export type SlideLayout = z.infer<typeof SlideLayout>;
export const VisualStyle = z.enum(["editorial-dark", "lime-pop", "mono-minimal"]);
export type VisualStyle = z.infer<typeof VisualStyle>;

export const SlideContent = z.object({
  layout: SlideLayout,
  kicker: z.string().default(""),
  headline: z.string(),
  body: z.string().default(""),
  ctaText: z.string().default(""),
  productAssetId: z.string().nullable().default(null),
  backgroundImageId: z.string().nullable().default(null),
  style: VisualStyle.default("editorial-dark"),
  showDemoBadge: z.boolean().default(true),
});
export type SlideContent = z.infer<typeof SlideContent>;

export const CarouselSlide = SlideContent.extend({
  id,
  conceptId: id,
  campaignId: id,
  order: z.number().int(),
  format: FormatKey,
  version: z.number().int().default(1),
  history: z
    .array(SlideContent.extend({ version: z.number().int(), savedAt: isoDate, savedBy: z.string().default("") }))
    .default([]),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type CarouselSlide = z.infer<typeof CarouselSlide>;

export const GeneratedImage = z.object({
  id,
  campaignId: id,
  conceptId: z.string().nullable().default(null),
  slideId: z.string().nullable().default(null),
  kind: z.enum(["background", "composite"]),
  provider: z.string(),
  model: z.string().default(""),
  mode: RunMode,
  promptId: z.string().nullable().default(null),
  storagePath: z.string(),
  mimeType: z.string().default("image/png"),
  width: z.number().int(),
  height: z.number().int(),
  seed: z.string().default(""),
  createdAt: isoDate,
});
export type GeneratedImage = z.infer<typeof GeneratedImage>;

export const Prompt = z.object({
  id,
  campaignId: id,
  stage: StageKey,
  conceptId: z.string().nullable().default(null),
  slideId: z.string().nullable().default(null),
  templateId: z.string(),
  templateVersion: z.string(),
  system: z.string().default(""),
  user: z.string(),
  provider: z.string(),
  model: z.string().default(""),
  createdAt: isoDate,
});
export type Prompt = z.infer<typeof Prompt>;

export const QACategory = z.enum([
  "product_accuracy",
  "declaration_accuracy",
  "claims",
  "brand_consistency",
  "spelling",
  "readability",
  "contrast",
  "dimensions",
  "safe_margins",
  "cta",
  "visual_quality",
  "approval",
]);
export type QACategory = z.infer<typeof QACategory>;

export const QualityCheck = z.object({
  id,
  campaignId: id,
  conceptId: z.string().nullable().default(null),
  slideId: z.string().nullable().default(null),
  category: QACategory,
  label: z.string(),
  status: QAStatus,
  severity: Severity,
  details: z.string().default(""),
  evidence: z.array(z.string()).default([]),
  origin: z.enum(["auto", "ai", "manual"]),
  /** for manual overrides: the auto check this one supersedes */
  supersedes: z.string().nullable().default(null),
  reviewer: z.string().nullable().default(null),
  runId: z.string().nullable().default(null),
  createdAt: isoDate,
});
export type QualityCheck = z.infer<typeof QualityCheck>;

export const Approval = z.object({
  id,
  campaignId: id,
  targetType: z.enum(["stage", "concept", "campaign", "quality_check"]),
  targetId: z.string(),
  decision: z.enum(["approved", "rejected", "changes_requested"]),
  reviewer: z.string().min(1),
  role: z.string().default(""),
  note: z.string().default(""),
  createdAt: isoDate,
});
export type Approval = z.infer<typeof Approval>;

export const ExportKind = z.enum(["zip", "pdf", "json", "captions", "prompts", "slide_png", "slide_jpg"]);
export type ExportKind = z.infer<typeof ExportKind>;

export const ExportRecord = z.object({
  id,
  campaignId: id,
  kind: ExportKind,
  fileName: z.string(),
  sizeBytes: z.number().int(),
  createdBy: z.string().default(""),
  createdAt: isoDate,
});
export type ExportRecord = z.infer<typeof ExportRecord>;

/* ───────────── Table registry ───────────── */

export const TABLES = {
  users: User,
  brands: Brand,
  brand_assets: BrandAsset,
  products: Product,
  sources: Source,
  campaigns: Campaign,
  stage_runs: StageRun,
  content_concepts: ContentConcept,
  captions: Caption,
  carousel_slides: CarouselSlide,
  generated_images: GeneratedImage,
  prompts: Prompt,
  quality_checks: QualityCheck,
  approvals: Approval,
  exports: ExportRecord,
} as const;

export type TableName = keyof typeof TABLES;
export type RowOf<T extends TableName> = z.infer<(typeof TABLES)[T]>;
