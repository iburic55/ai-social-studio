import { route } from "@/lib/api";
import { AssetKind } from "@/lib/domain/schemas";
import { getBrandOwned } from "@/lib/services/bundle";
import { storeAsset } from "@/lib/services/sources";
import { AppError } from "@/lib/util/errors";

/** Multipart upload: fields file (1..n), kind, productId?, official ("true"/"false"), notes? */
export const POST = route<{ id: string }>(async (ctx, req, { id }) => {
  await getBrandOwned(ctx, id);
  const form = await req.formData().catch(() => null);
  if (!form) throw new AppError("Očekuje se multipart/form-data", 400);
  const kind = AssetKind.parse(form.get("kind") ?? "photo");
  const productId = (form.get("productId") as string) || null;
  if (productId) {
    const p = await ctx.repo.get("products", productId);
    if (!p || p.brandId !== id) throw new AppError("Proizvod ne pripada brendu", 422);
  }
  const files = form.getAll("file").filter((f): f is File => typeof f === "object" && "arrayBuffer" in f);
  if (!files.length) throw new AppError("Nije odabrana nijedna datoteka", 400);
  const out = [];
  for (const f of files) {
    const a = await storeAsset(ctx, {
      brandId: id, kind, productId, fileName: f.name || "upload", mimeType: f.type || "application/octet-stream",
      data: Buffer.from(await f.arrayBuffer()), official: form.get("official") === "true", notes: (form.get("notes") as string) || "",
    });
    const { storagePath: _s, ...rest } = a;
    out.push(rest);
  }
  return out;
});
