import { AppError, route } from "@/server/errors";
import { sendFile, type Params } from "@/server/http";
import { repo, getBrand } from "@/server/repo";
import { renderCoverJpeg } from "@/server/render/engine";
import { slug } from "@/lib/util";

export const runtime = "nodejs";

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const content = await repo().getContent((await params).id);
  if (!content) throw new AppError("Objava nije pronađena.", 404);
  const buf = await renderCoverJpeg(content, await getBrand());
  return sendFile(req, buf, "image/jpeg", { download: `${slug(content.title) || "naslovnica"}-naslovnica.jpg`, cache: "no-store" });
});
