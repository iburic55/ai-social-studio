import sharp from "sharp";
import { AppError, route, json } from "@/server/errors";
import { sendFile } from "@/server/http";
import { repo, getBrand } from "@/server/repo";
import { storage, studioKey } from "@/server/storage";

export const runtime = "nodejs";

export const GET = route(async (req) => {
  const brand = await getBrand();
  if (!brand.logoKey) throw new AppError("Logo nije postavljen.", 404);
  return sendFile(req, await storage().get(brand.logoKey), "image/png", { cache: "no-cache" });
});

/** Upload logo (PNG/JPG/WebP/SVG ≤ 5 MB) → normalised transparent PNG, max 1200 px. */
export const POST = route(async (req) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new AppError("Nedostaje datoteka.");
  if (file.size > 5 * 1024 * 1024) throw new AppError("Logo smije imati najviše 5 MB.", 413);
  let png: Buffer;
  try {
    png = await sharp(Buffer.from(await file.arrayBuffer()), { density: 300 }).resize(1200, 1200, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  } catch {
    throw new AppError("Logo se ne može pročitati. Koristite PNG (preporučeno, s prozirnom pozadinom), JPG, WebP ili SVG.", 415);
  }
  const brand = await getBrand();
  const key = studioKey("brand", "logo.png");
  await storage().put(key, png, "image/png");
  const next = { ...brand, logoKey: key, logoVersion: Date.now() };
  await repo().saveBrand(next);
  return json({ brand: next });
});

export const DELETE = route(async () => {
  const brand = await getBrand();
  if (brand.logoKey) await storage().remove([brand.logoKey]);
  const next = { ...brand, logoKey: undefined, logoVersion: Date.now() };
  await repo().saveBrand(next);
  return json({ brand: next });
});
