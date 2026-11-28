import "server-only";
import sharp from "sharp";
import type { AppContext } from "@/lib/context";
import type { Brand, BrandAsset, Source, SourceKind } from "@/lib/domain/schemas";
import { safeFetch, validateUrl } from "@/lib/sources/fetcher";
import { extractMeta } from "@/lib/sources/extract";
import { serverEnv } from "@/lib/util/env";
import { AppError } from "@/lib/util/errors";
import { newId, nowIso, sha256 } from "@/lib/util/ids";

export function instagramUrl(handle: string) {
  const h = handle.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "");
  return h ? `https://www.instagram.com/${h}/` : "";
}

/** Create Source rows for every URL the brand/brief references (idempotent by URL). */
export async function ensureBrandSources(ctx: AppContext, brand: Brand, extra: { url: string; kind: SourceKind }[] = []) {
  const existing = await ctx.repo.list("sources", { brandId: brand.id });
  const wanted: { url: string; kind: SourceKind }[] = [];
  if (brand.website) wanted.push({ url: brand.website, kind: "official_website" });
  if (brand.instagramHandle) wanted.push({ url: instagramUrl(brand.instagramHandle), kind: "instagram" });
  brand.competitors.filter((c) => validateUrl(c)).forEach((url) => wanted.push({ url, kind: "competitor" }));
  brand.visualReferences.filter((c) => validateUrl(c)).forEach((url) => wanted.push({ url, kind: "visual_reference" }));
  wanted.push(...extra.filter((e) => validateUrl(e.url)));
  const created: Source[] = [];
  for (const w of wanted) {
    const norm = validateUrl(w.url)!.toString();
    if (existing.some((s) => s.url === norm) || created.some((s) => s.url === norm)) continue;
    created.push(
      await ctx.repo.insert("sources", {
        id: newId(),
        brandId: brand.id,
        campaignId: null,
        url: norm,
        title: "",
        kind: w.kind,
        fetchStatus: "not_fetched",
        httpStatus: null,
        fetchedAt: null,
        contentHash: "",
        excerpt: "",
        error: "",
        verification: "needs_review",
        createdAt: nowIso(),
      }),
    );
  }
  return [...existing, ...created];
}

export function excerptFromHtml(html: string) {
  const m = extractMeta(html);
  return {
    title: m.ogTitle || m.title,
    excerpt: [
      `TITLE: ${m.title}`,
      m.description && `META DESCRIPTION: ${m.description}`,
      m.ogDescription && m.ogDescription !== m.description && `OG DESCRIPTION: ${m.ogDescription}`,
      m.siteName && `SITE NAME: ${m.siteName}`,
      m.lang && `HTML LANG: ${m.lang}`,
      m.themeColor && `META THEME-COLOR: ${m.themeColor}`,
      m.headings.length && `HEADINGS: ${m.headings.slice(0, 25).join(" | ")}`,
      `TEXT: ${m.text.slice(0, 4000)}`,
    ]
      .filter(Boolean)
      .join("\n"),
    meta: m,
  };
}

/** Fetch a source and store its excerpt. Returns the updated source and raw HTML (if any). */
export async function fetchSource(ctx: AppContext, source: Source, force = false): Promise<{ source: Source; html: string | null }> {
  const fresh = source.fetchedAt && Date.now() - Date.parse(source.fetchedAt) < 6 * 3600_000;
  if (!force && fresh && source.fetchStatus === "fetched") return { source, html: null };
  const env = serverEnv();
  const res = await safeFetch(source.url, { userAgent: env.fetchUserAgent, timeoutMs: env.fetchTimeoutMs, allowPrivate: env.allowPrivateFetch });
  if (!res.ok) {
    const updated = await ctx.repo.update("sources", source.id, {
      fetchStatus: res.reason === "blocked" ? "blocked" : "unavailable",
      httpStatus: res.status,
      fetchedAt: res.fetchedAt,
      error: res.error,
    });
    return { source: updated, html: null };
  }
  const html = res.body.toString("utf8");
  const { title, excerpt } = excerptFromHtml(html);
  const updated = await ctx.repo.update("sources", source.id, {
    fetchStatus: "fetched",
    httpStatus: res.status,
    fetchedAt: res.fetchedAt,
    title: title || source.title,
    excerpt,
    contentHash: sha256(res.body),
    error: "",
    verification: source.kind === "official_website" || source.kind === "product_page" ? "verified" : source.verification,
  });
  return { source: updated, html };
}

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/gif", "image/avif"]);
const DOC_TYPES = new Set(["application/pdf", "text/plain", "text/markdown", "text/csv"]);
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export function assetKey(ctx: AppContext, brandId: string, id: string, fileName: string) {
  const safe = fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/-+/g, "-").slice(-80) || "file";
  return `${ctx.user.id}/brands/${brandId}/assets/${id}-${safe}`;
}

/** Validate and store an uploaded / downloaded asset. Images are probed with sharp (real dimensions, real format). */
export async function storeAsset(
  ctx: AppContext,
  args: { brandId: string; kind: BrandAsset["kind"]; fileName: string; mimeType: string; data: Buffer; productId?: string | null; official: boolean; sourceUrl?: string | null; notes?: string },
): Promise<BrandAsset> {
  if (args.data.length === 0) throw new AppError("Prazna datoteka", 400);
  if (args.data.length > MAX_UPLOAD_BYTES) throw new AppError("Datoteka je veća od 15 MB", 413);
  const isImage = IMAGE_TYPES.has(args.mimeType);
  if (!isImage && !DOC_TYPES.has(args.mimeType)) throw new AppError(`Nepodržan tip datoteke: ${args.mimeType}`, 415);
  if (["logo", "packshot", "photo"].includes(args.kind) && !isImage) throw new AppError("Logo, packshot i fotografija moraju biti slike", 415);
  let width: number | null = null;
  let height: number | null = null;
  let mimeType = args.mimeType;
  if (isImage) {
    try {
      const meta = await sharp(args.data).metadata();
      width = meta.width ?? null;
      height = meta.height ?? null;
      const fmt = meta.format === "jpeg" ? "image/jpeg" : meta.format === "svg" ? "image/svg+xml" : meta.format ? `image/${meta.format}` : mimeType;
      mimeType = fmt;
    } catch {
      throw new AppError("Datoteka nije valjana slika", 415);
    }
  } else if (args.mimeType === "application/pdf" && args.data.subarray(0, 5).toString() !== "%PDF-") {
    throw new AppError("Datoteka nije valjan PDF", 415);
  }
  const id = newId();
  const storagePath = assetKey(ctx, args.brandId, id, args.fileName);
  await ctx.storage.put(storagePath, args.data, mimeType);
  return ctx.repo.insert("brand_assets", {
    id,
    brandId: args.brandId,
    productId: args.productId ?? null,
    kind: args.kind,
    fileName: args.fileName,
    mimeType,
    sizeBytes: args.data.length,
    storagePath,
    width,
    height,
    official: args.official,
    sourceUrl: args.sourceUrl ?? null,
    sha256: sha256(args.data),
    notes: args.notes ?? "",
    createdAt: nowIso(),
  });
}

/** Download an image from the product's official domain and store it as an official packshot. */
export async function importOfficialImage(ctx: AppContext, args: { brandId: string; productId: string; url: string; productUrl: string; notes?: string }) {
  const u = validateUrl(args.url);
  const pu = validateUrl(args.productUrl);
  if (!u) throw new AppError("Neispravan URL slike", 400);
  const sameDomain = Boolean(pu && (u.hostname === pu.hostname || u.hostname.endsWith(`.${pu.hostname.replace(/^www\./, "")}`)));
  const env = serverEnv();
  const res = await safeFetch(u.toString(), { userAgent: env.fetchUserAgent, timeoutMs: env.fetchTimeoutMs, accept: "image/*", allowPrivate: env.allowPrivateFetch });
  if (!res.ok) throw new AppError(`Slika nije dohvaćena: ${res.error}`, 502);
  const mime = res.contentType.split(";")[0].trim() || "image/jpeg";
  return storeAsset(ctx, {
    brandId: args.brandId,
    productId: args.productId,
    kind: "packshot",
    fileName: u.pathname.split("/").pop() || "packshot",
    mimeType: mime,
    data: res.body,
    official: sameDomain,
    sourceUrl: u.toString(),
    notes: args.notes ?? (sameDomain ? "Preuzeto sa službene domene proizvoda." : "Preuzeto s domene koja nije službena domena proizvoda — nije označeno kao službeno."),
  });
}
