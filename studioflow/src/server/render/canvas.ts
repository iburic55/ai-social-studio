import "server-only";
import path from "node:path";
import { createCanvas, GlobalFonts, loadImage, type Image } from "@napi-rs/canvas";
import type { Brand, Content } from "@/lib/types";
import type { Assets, Ctx, Img } from "@/lib/render/frame";
import { storage } from "../storage";
import { repo } from "../repo";

let fontsReady = false;
export function ensureFonts() {
  if (fontsReady) return;
  const dir = path.join(process.cwd(), "assets", "fonts");
  for (const f of ["EBGaramond_500Medium", "EBGaramond_600SemiBold"])
    GlobalFonts.registerFromPath(path.join(dir, f + ".ttf"), "EB Garamond");
  for (const f of ["Inter_400Regular", "Inter_500Medium", "Inter_600SemiBold", "Inter_700Bold"]) GlobalFonts.registerFromPath(path.join(dir, f + ".ttf"), "Inter");
  fontsReady = true;
}

export function makeCanvas(w: number, h: number) {
  ensureFonts();
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d") as unknown as Ctx;
  return { canvas, ctx };
}

function grainTile(): Img {
  const c = createCanvas(160, 160);
  const ctx = c.getContext("2d");
  const id = ctx.createImageData(160, 160);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 120;
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
    id.data[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return c as unknown as Img;
}

/** Load the derived "work" images (never the originals) + logo for a content item. */
export async function loadAssets(content: Content, brand: Brand, extraMediaIds: string[] = []): Promise<Assets> {
  const ids = [...new Set([...content.clips.map((c) => c.mediaId), ...(content.coverMediaId ? [content.coverMediaId] : []), ...extraMediaIds])];
  const images = new Map<string, Img>();
  await Promise.all(
    ids.map(async (id) => {
      const m = await repo().getMedia(id);
      if (!m?.keys.work) return;
      const img: Image = await loadImage(await storage().get(m.keys.work));
      images.set(id, img as unknown as Img);
    }),
  );
  let logo: Img | null = null;
  if (brand.logoKey) {
    try {
      logo = (await loadImage(await storage().get(brand.logoKey))) as unknown as Img;
    } catch {
      logo = null;
    }
  }
  return { images, logo, grain: grainTile() };
}
