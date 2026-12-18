import { AppError, route } from "@/server/errors";
import { sendFile, type Params } from "@/server/http";
import { repo } from "@/server/repo";
import { storage } from "@/server/storage";

export const runtime = "nodejs";

/** ?v=thumb | work | original (original = untouched upload, optional download) */
export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const m = await repo().getMedia((await params).id);
  if (!m) throw new AppError("Datoteka nije pronađena.", 404);
  const url = new URL(req.url);
  const v = url.searchParams.get("v") ?? "thumb";
  if (v === "original") {
    const ext = m.keys.original.split(".").pop();
    return sendFile(req, await storage().get(m.keys.original), m.mime, { download: url.searchParams.has("dl") ? m.name.replace(/\.[^.]+$/, "") + "." + ext : undefined });
  }
  const key = v === "work" ? m.keys.work : m.keys.thumb;
  if (!key) throw new AppError("Pregled nije dostupan za ovu datoteku.", 404);
  return sendFile(req, await storage().get(key), "image/jpeg");
});
