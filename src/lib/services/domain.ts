import "server-only";
import { z } from "zod";
import type { AppContext } from "@/lib/context";
import {
  Brand,
  BrandInput,
  BrandIntelligence,
  CampaignBrief,
  CampaignInput,
  ConceptPatch,
  SlideContent,
  type Campaign,
  type Product,
} from "@/lib/domain/schemas";
import { markStale } from "@/lib/ai/orchestrator";
import { checkKey, LOCKED_LABEL_PREFIXES } from "@/lib/qa/checks";
import { evaluateGate } from "@/lib/qa/gate";
import { validateUrl } from "@/lib/sources/fetcher";
import { AppError, notFound } from "@/lib/util/errors";
import { newId, nowIso } from "@/lib/util/ids";
import { getBrandOwned, getCampaignOwned, loadCampaignBundle } from "./bundle";
import { snapshotSlide } from "@/lib/ai/stages/visuals";

const DEFAULT_PALETTE = Brand.shape.palette.parse(undefined);

/**
 * Zod `.partial()` still applies field defaults, which would silently overwrite
 * stored values on PATCH. Keep only the keys the client actually sent.
 */
export function onlyProvided<T extends Record<string, unknown>>(parsed: T, raw: unknown): Partial<T> {
  const keys = raw && typeof raw === "object" ? Object.keys(raw as object) : [];
  return Object.fromEntries(Object.entries(parsed).filter(([k]) => keys.includes(k))) as Partial<T>;
}

/* ───────────── Brands ───────────── */

export async function listBrands(ctx: AppContext) {
  return (await ctx.repo.list("brands", { ownerId: ctx.user.id })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createBrand(ctx: AppContext, raw: unknown) {
  const input = BrandInput.parse(raw);
  if (input.website && !validateUrl(input.website)) throw new AppError("Web-stranica mora biti valjan http(s) URL", 422);
  const extra = BrandCreateExtras.parse(raw ?? {});
  const now = nowIso();
  return ctx.repo.insert(
    "brands",
    Brand.parse({ ...input, id: newId(), ownerId: ctx.user.id, palette: { ...DEFAULT_PALETTE, ...(extra.palette ?? {}) }, intelligence: extra.intelligence ?? null, isDemo: false, createdAt: now, updatedAt: now }),
  );
}

/** Optional AI-autofill extras accepted on create (palette suggestion + brand intelligence). */
const BrandCreateExtras = z.object({
  palette: Brand.shape.palette.unwrap().partial().optional(),
  intelligence: BrandIntelligence.nullable().optional(),
});

const BrandPatch = BrandInput.partial().extend({
  palette: Brand.shape.palette.unwrap().partial().optional(),
  intelligence: BrandIntelligence.nullable().optional(),
});

export async function updateBrand(ctx: AppContext, brandId: string, raw: unknown) {
  const brand = await getBrandOwned(ctx, brandId);
  const patch = onlyProvided(BrandPatch.parse(raw), raw);
  if (patch.website && !validateUrl(patch.website)) throw new AppError("Web-stranica mora biti valjan http(s) URL", 422);
  return ctx.repo.update("brands", brandId, { ...patch, palette: patch.palette ? { ...brand.palette, ...patch.palette } : brand.palette, updatedAt: nowIso() });
}

/** Deletes a brand with its assets, products and sources. With cascade, also every campaign of the brand. */
export async function deleteBrand(ctx: AppContext, brandId: string, opts: { cascade?: boolean } = {}) {
  await getBrandOwned(ctx, brandId);
  const campaigns = await ctx.repo.list("campaigns", { brandId });
  if (campaigns.length && !opts.cascade) throw new AppError(`Brend ima ${campaigns.length} kampanj${campaigns.length === 1 ? "u" : "e"} — obriši ih ili odaberi „obriši i kampanje”.`, 409, "has_campaigns", { campaigns: campaigns.length });
  for (const c of campaigns) await deleteCampaign(ctx, c.id);
  for (const a of await ctx.repo.list("brand_assets", { brandId })) await ctx.storage.remove(a.storagePath).catch(() => undefined);
  await ctx.repo.removeWhere("brand_assets", { brandId });
  await ctx.repo.removeWhere("products", { brandId });
  await ctx.repo.removeWhere("sources", { brandId });
  await ctx.repo.remove("brands", brandId);
}

/* ───────────── Products ───────────── */

const ProductInput = z.object({
  name: z.string().min(1, "Naziv proizvoda je obavezan"),
  url: z.string().default(""),
  selectedVariantSku: z.string().default(""),
});

/** A product URL must be the product's own page — not an image/file and not the site's homepage. */
export function assertProductPageUrl(raw: string) {
  const u = validateUrl(raw);
  if (!u) throw new AppError("URL proizvoda nije valjan", 422);
  if (/\.(png|jpe?g|webp|gif|svg|pdf|zip)(\?|$)/i.test(u.pathname)) throw new AppError("To je poveznica na sliku ili datoteku, a ne na stranicu proizvoda. Otvori proizvod na webu i kopiraj adresu iz preglednika, ili koristi „Pronađi proizvode na stranici”.", 422);
  if (u.pathname.replace(/\/+$/, "").replace(/^\/(hr|en|de)$/i, "") === "") throw new AppError("To je naslovnica web-stranice, a ne stranica proizvoda. Koristi „Pronađi proizvode na stranici” ili zalijepi adresu stranice proizvoda.", 422);
}

export async function createProduct(ctx: AppContext, brandId: string, raw: unknown): Promise<Product> {
  await getBrandOwned(ctx, brandId);
  const input = ProductInput.parse(raw);
  if (input.url) assertProductPageUrl(input.url);
  const now = nowIso();
  return ctx.repo.insert("products", {
    id: newId(), brandId, name: input.name, url: input.url, sku: "", selectedVariantSku: input.selectedVariantSku, selectedVariantName: "", ean: "", description: "", composition: "", usage: "", servingSize: "",
    nutrition: [], nutritionScope: "", variants: [], price: null, officialImageUrls: [], facts: [], conflicts: [], researchStatus: "not_researched", researchedAt: null, sourceIds: [], createdAt: now, updatedAt: now,
  });
}

export async function updateProduct(ctx: AppContext, productId: string, raw: unknown) {
  const p = await ctx.repo.get("products", productId);
  if (!p) throw notFound("Proizvod");
  await getBrandOwned(ctx, p.brandId);
  const patch = ProductInput.partial().parse(raw);
  if (patch.url) assertProductPageUrl(patch.url);
  const variant = patch.selectedVariantSku ? p.variants.find((v) => v.sku === patch.selectedVariantSku) : undefined;
  return ctx.repo.update("products", productId, {
    ...patch,
    ...(variant ? { selectedVariantName: variant.name, ean: variant.ean, price: variant.price != null ? { amount: variant.price, currency: variant.currency, checkedAt: p.researchedAt ?? nowIso(), sourceId: p.sourceIds[0] ?? "" } : null } : {}),
    updatedAt: nowIso(),
  });
}

export async function deleteProduct(ctx: AppContext, productId: string) {
  const p = await ctx.repo.get("products", productId);
  if (!p) return;
  await getBrandOwned(ctx, p.brandId);
  await ctx.repo.remove("products", productId);
}

/* ───────────── Campaigns ───────────── */

export async function listCampaigns(ctx: AppContext) {
  const [campaigns, brands] = await Promise.all([ctx.repo.list("campaigns", { ownerId: ctx.user.id }), ctx.repo.list("brands", { ownerId: ctx.user.id })]);
  return campaigns
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((c) => ({ ...c, brandName: brands.find((b) => b.id === c.brandId)?.name ?? "—" }));
}

export async function createCampaign(ctx: AppContext, raw: unknown): Promise<Campaign> {
  const input = CampaignInput.parse(raw);
  const brand = await getBrandOwned(ctx, input.brandId);
  const products = await ctx.repo.list("products", { brandId: brand.id });
  const bad = input.productIds.filter((id) => !products.some((p) => p.id === id));
  if (bad.length) throw new AppError("Odabrani proizvod ne pripada brendu", 422);
  const rawBrief = (raw as { brief?: Record<string, unknown> })?.brief ?? {};
  const provided = Object.fromEntries(Object.entries(onlyProvided(input.brief, rawBrief)).filter(([, v]) => v !== "" && v != null));
  const brief = CampaignBrief.parse({
    audience: brand.targetAudience,
    market: brand.market,
    tone: brand.toneOfVoice,
    objective: brand.campaignGoal,
    ...provided,
  });
  const now = nowIso();
  return ctx.repo.insert("campaigns", {
    id: newId(), brandId: brand.id, ownerId: ctx.user.id, name: input.name, brief, productIds: input.productIds, status: "draft", stages: {}, isDemo: false, demoDisclaimer: "", createdAt: now, updatedAt: now,
  });
}

const CampaignPatch = z.object({ name: z.string().min(1).optional(), brief: CampaignBrief.partial().optional(), productIds: z.array(z.string()).optional() });

export async function updateCampaign(ctx: AppContext, campaignId: string, raw: unknown) {
  const c = await getCampaignOwned(ctx, campaignId);
  const patch = onlyProvided(CampaignPatch.parse(raw), raw);
  const briefPatch = patch.brief ? onlyProvided(patch.brief, (raw as { brief?: unknown }).brief) : null;
  const updated = await ctx.repo.update("campaigns", campaignId, { ...patch, brief: briefPatch ? CampaignBrief.parse({ ...c.brief, ...briefPatch }) : c.brief, updatedAt: nowIso() });
  if (patch.brief || patch.productIds) {
    const stages = { ...updated.stages };
    if (stages.briefing && stages.briefing.status !== "idle") stages.briefing = { ...stages.briefing, status: "stale", updatedAt: nowIso() };
    await ctx.repo.update("campaigns", campaignId, { stages });
    await markStale(ctx, campaignId, "briefing");
  }
  return ctx.repo.get("campaigns", campaignId);
}

export async function deleteCampaign(ctx: AppContext, campaignId: string) {
  await getCampaignOwned(ctx, campaignId);
  // remove generated files too (backgrounds, export ZIPs), not only database rows
  for (const i of await ctx.repo.list("generated_images", { campaignId })) await ctx.storage.remove(i.storagePath).catch(() => undefined);
  for (const e of await ctx.repo.list("exports", { campaignId })) await ctx.storage.remove(`${ctx.user.id}/campaigns/${campaignId}/exports/${e.id}.zip`).catch(() => undefined);
  for (const t of ["carousel_slides", "captions", "content_concepts", "generated_images", "prompts", "quality_checks", "approvals", "stage_runs", "exports"] as const) {
    await ctx.repo.removeWhere(t, { campaignId } as never);
  }
  await ctx.repo.remove("campaigns", campaignId);
}

/** New campaign with the same brief and products, without any generated content. */
export async function duplicateCampaign(ctx: AppContext, campaignId: string) {
  const c = await getCampaignOwned(ctx, campaignId);
  return createCampaign(ctx, { brandId: c.brandId, name: `${c.name} (kopija)`, brief: c.brief, productIds: c.productIds });
}

/* ───────────── Concepts ───────────── */

async function conceptOwned(ctx: AppContext, conceptId: string) {
  const c = await ctx.repo.get("content_concepts", conceptId);
  if (!c) throw notFound("Koncept");
  await getCampaignOwned(ctx, c.campaignId);
  return c;
}

export async function updateConcept(ctx: AppContext, conceptId: string, raw: unknown) {
  const c = await conceptOwned(ctx, conceptId);
  const patch = onlyProvided(ConceptPatch.parse(raw), raw);
  const updated = await ctx.repo.update("content_concepts", conceptId, { ...patch, status: c.status === "approved" ? "draft" : c.status, approvedBy: null, approvedAt: null, version: c.version + 1, updatedAt: nowIso() });
  await markStale(ctx, c.campaignId, "strategy");
  return updated;
}

export async function decideConcept(ctx: AppContext, conceptId: string, raw: unknown) {
  const c = await conceptOwned(ctx, conceptId);
  const { decision, reviewer, note } = z.object({ decision: z.enum(["approved", "rejected", "draft"]), reviewer: z.string().default(""), note: z.string().default("") }).parse(raw);
  if (decision !== "draft" && !reviewer.trim()) throw new AppError("Upiši ime odobravatelja.", 422);
  if (decision !== "draft") await ctx.repo.insert("approvals", { id: newId(), campaignId: c.campaignId, targetType: "concept", targetId: c.id, decision, reviewer, role: "", note, createdAt: nowIso() });
  const updated = await ctx.repo.update("content_concepts", conceptId, { status: decision, approvedBy: decision === "approved" ? reviewer : null, approvedAt: decision === "approved" ? nowIso() : null, updatedAt: nowIso() });
  const camp = await ctx.repo.get("campaigns", c.campaignId);
  if (camp?.stages.qa && ["done", "approved"].includes(camp.stages.qa.status)) await ctx.repo.update("campaigns", c.campaignId, { stages: { ...camp.stages, qa: { ...camp.stages.qa, status: "stale", updatedAt: nowIso() } } });
  return updated;
}

/* ───────────── Captions ───────────── */

export async function saveCaption(ctx: AppContext, conceptId: string, raw: unknown) {
  const c = await conceptOwned(ctx, conceptId);
  const input = z.object({ text: z.string().min(1, "Caption ne smije biti prazan"), hashtags: z.array(z.string()).default([]), altText: z.string().default("") }).parse(raw);
  const all = await ctx.repo.list("captions", { conceptId });
  const version = all.reduce((m, x) => Math.max(m, x.version), 0) + 1;
  const row = await ctx.repo.insert("captions", { id: newId(), conceptId, campaignId: c.campaignId, version, text: input.text, hashtags: input.hashtags, altText: input.altText, origin: "human", createdBy: ctx.user.name || ctx.user.email, createdAt: nowIso() });
  // a caption is not part of the slides: re-check QA/export, but never invalidate (and risk re-composing) the human-edited carousel
  await markStale(ctx, c.campaignId, "carousel");
  return row;
}

/* ───────────── Slides ───────────── */

async function slideOwned(ctx: AppContext, slideId: string) {
  const s = await ctx.repo.get("carousel_slides", slideId);
  if (!s) throw notFound("Slajd");
  await getCampaignOwned(ctx, s.campaignId);
  return s;
}

export async function updateSlide(ctx: AppContext, slideId: string, raw: unknown) {
  const s = await slideOwned(ctx, slideId);
  const patch = onlyProvided(SlideContent.partial().parse(raw), raw);
  if (patch.productAssetId) {
    const asset = await ctx.repo.get("brand_assets", patch.productAssetId);
    if (!asset || asset.kind !== "packshot") throw new AppError("Odabrani asset nije packshot", 422);
  }
  const updated = await snapshotSlide({ ctx }, s, patch, ctx.user.name || "ručna izmjena");
  await markStale(ctx, s.campaignId, "carousel");
  return updated;
}

export async function restoreSlideVersion(ctx: AppContext, slideId: string, version: number) {
  const s = await slideOwned(ctx, slideId);
  const snap = s.history.find((h) => h.version === version);
  if (!snap) throw notFound("Verzija slajda");
  const { version: _v, savedAt: _s, savedBy: _b, ...content } = snap;
  const updated = await snapshotSlide({ ctx }, s, content, `vraćeno na v${version}`);
  await markStale(ctx, s.campaignId, "carousel");
  return updated;
}

export async function addSlide(ctx: AppContext, conceptId: string, raw: unknown) {
  const c = await conceptOwned(ctx, conceptId);
  const input = SlideContent.partial().extend({ format: z.enum(["feed", "square", "story"]).default("feed") }).parse(raw);
  const slides = (await ctx.repo.list("carousel_slides", { conceptId })).filter((s) => s.format === input.format);
  const camp = await ctx.repo.get("campaigns", c.campaignId);
  const now = nowIso();
  const row = await ctx.repo.insert("carousel_slides", {
    id: newId(), conceptId, campaignId: c.campaignId, order: slides.length, format: input.format, layout: input.layout ?? "statement", kicker: input.kicker ?? "", headline: input.headline ?? "Novi slajd",
    body: input.body ?? "", ctaText: input.ctaText ?? "", productAssetId: input.productAssetId ?? null, backgroundImageId: input.backgroundImageId ?? slides[0]?.backgroundImageId ?? null,
    style: input.style ?? slides[0]?.style ?? "editorial-dark", showDemoBadge: camp?.isDemo ?? false, version: 1, history: [], createdAt: now, updatedAt: now,
  });
  await markStale(ctx, c.campaignId, "carousel");
  return row;
}

export async function deleteSlide(ctx: AppContext, slideId: string) {
  const s = await slideOwned(ctx, slideId);
  await ctx.repo.remove("carousel_slides", slideId);
  const rest = (await ctx.repo.list("carousel_slides", { conceptId: s.conceptId })).filter((x) => x.format === s.format).sort((a, b) => a.order - b.order);
  for (const [i, x] of rest.entries()) if (x.order !== i) await ctx.repo.update("carousel_slides", x.id, { order: i });
  await markStale(ctx, s.campaignId, "carousel");
}

/* ───────────── QA manual review ───────────── */

export async function reviewCheck(ctx: AppContext, checkId: string, raw: unknown) {
  const check = await ctx.repo.get("quality_checks", checkId);
  if (!check) throw notFound("Provjera");
  await getCampaignOwned(ctx, check.campaignId);
  const input = z.object({ status: z.enum(["PASS", "FAIL", "HUMAN_REVIEW"]), reviewer: z.string().min(1, "Upiši ime recenzenta"), note: z.string().min(3, "Obrazloženje je obavezno") }).parse(raw);
  if (check.origin === "manual") throw new AppError("Ručna odluka se ne može ponovno nadjačati — nadjačaj izvornu provjeru.", 409);
  if (input.status === "PASS" && check.status === "FAIL" && LOCKED_LABEL_PREFIXES.some((p) => check.label.startsWith(p))) {
    throw new AppError("Ova provjera se ne može ručno odobriti — ispravi sadržaj i ponovno pokreni QA.", 409, "locked");
  }
  await ctx.repo.insert("approvals", { id: newId(), campaignId: check.campaignId, targetType: "quality_check", targetId: check.id, decision: input.status === "PASS" ? "approved" : input.status === "FAIL" ? "rejected" : "changes_requested", reviewer: input.reviewer, role: "", note: input.note, createdAt: nowIso() });
  return ctx.repo.insert("quality_checks", {
    id: newId(), campaignId: check.campaignId, conceptId: check.conceptId, slideId: check.slideId, category: check.category, label: check.label, status: input.status, severity: check.severity,
    details: input.note, evidence: [`Ručna provjera: ${input.reviewer}`], origin: "manual", supersedes: checkKey(check), reviewer: input.reviewer, runId: null, createdAt: nowIso(),
  });
}

/* ───────────── Campaign approval & publish gate ───────────── */

export async function approveCampaign(ctx: AppContext, campaignId: string, raw: unknown) {
  await getCampaignOwned(ctx, campaignId);
  const input = z.object({ decision: z.enum(["approved", "rejected", "changes_requested"]), reviewer: z.string().min(1, "Upiši ime odgovorne osobe"), role: z.string().default(""), note: z.string().default("") }).parse(raw);
  return ctx.repo.insert("approvals", { id: newId(), campaignId, targetType: "campaign", targetId: campaignId, ...input, createdAt: nowIso() });
}

export async function getGate(ctx: AppContext, campaignId: string) {
  const b = await loadCampaignBundle(ctx, campaignId);
  return evaluateGate(b.campaign, b.concepts, b.checks, b.approvals);
}

export async function setPublishStatus(ctx: AppContext, campaignId: string, raw: unknown) {
  const { status } = z.object({ status: z.enum(["ready_to_publish", "in_review"]) }).parse(raw);
  if (status === "ready_to_publish") {
    const gate = await getGate(ctx, campaignId);
    if (!gate.canPublish) throw new AppError("Kampanja ne može biti označena kao Ready to Publish.", 409, "gate_blocked", { blockers: gate.blockers });
  }
  return ctx.repo.update("campaigns", campaignId, { status, updatedAt: nowIso() });
}
