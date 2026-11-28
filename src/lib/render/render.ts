import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { computeLayout, type LayoutInput, type LayoutResult } from "./layout";
import { SlideTree } from "./template";
import { satoriFonts } from "./fonts";

export type RenderInput = Omit<LayoutInput, "packshot" | "logo" | "hasBackgroundImage"> & {
  packshot?: { id: string; data: Buffer; mimeType: string } | null;
  logo?: { id: string; data: Buffer; mimeType: string } | null;
  background?: { data: Buffer; mimeType: string } | null;
};

export type RenderOutput = { png: Buffer; layout: LayoutResult; width: number; height: number };

const dataUri = (buf: Buffer, mime: string) => `data:${mime};base64,${buf.toString("base64")}`;

async function normaliseImage(data: Buffer) {
  // Re-encode to PNG (satori supports png/jpeg; this also strips unsupported formats like webp/avif)
  const img = sharp(data, { failOn: "none" });
  const meta = await img.metadata();
  const png = await img.png().toBuffer();
  // "hasAlpha" only means an alpha channel exists; require real transparency in the corners
  let transparent = false;
  if (meta.hasAlpha) {
    const { data, info } = await sharp(png).resize(16, 16, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const a = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];
    transparent = [a(0, 0), a(15, 0), a(0, 15), a(15, 15)].every((v) => v < 16);
  }
  return { png, width: meta.width ?? 1000, height: meta.height ?? 1000, hasAlpha: transparent };
}

export async function prepareLayout(input: RenderInput) {
  const pack = input.packshot ? await normaliseImage(input.packshot.data) : null;
  const logo = input.logo ? await normaliseImage(input.logo.data) : null;
  const bg = input.background ? await sharp(input.background.data).png().toBuffer() : null;
  const layout = computeLayout({
    ...input,
    packshot: pack && input.packshot ? { id: input.packshot.id, width: pack.width, height: pack.height, hasAlpha: pack.hasAlpha } : null,
    logo: logo && input.logo ? { id: input.logo.id, width: logo.width, height: logo.height } : null,
    hasBackgroundImage: Boolean(bg),
  });
  const images: Record<string, string> = {};
  if (pack && input.packshot) images[input.packshot.id] = dataUri(pack.png, "image/png");
  if (logo && input.logo) images[input.logo.id] = dataUri(logo.png, "image/png");
  return { layout, assets: { backgroundDataUri: bg ? dataUri(bg, "image/png") : null, images } };
}

async function toPng(layout: LayoutResult, assets: Awaited<ReturnType<typeof prepareLayout>>["assets"], hideText: boolean) {
  const svg = await satori(SlideTree({ layout, assets, hideText }) as never, { width: layout.width, height: layout.height, fonts: satoriFonts() });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "original" }, font: { loadSystemFonts: false } }).render().asPng());
}

export async function renderSlide(input: RenderInput): Promise<RenderOutput> {
  const { layout, assets } = await prepareLayout(input);
  const png = await toPng(layout, assets, false);
  const meta = await sharp(png).metadata();
  return { png, layout, width: meta.width ?? 0, height: meta.height ?? 0 };
}

/** Background-only render (everything except text) — used by QA to sample contrast behind text boxes. */
export async function renderBackgroundOnly(input: RenderInput) {
  const { layout, assets } = await prepareLayout(input);
  return { png: await toPng(layout, assets, true), layout };
}

export async function toJpeg(png: Buffer, quality = 92) {
  return sharp(png).flatten({ background: "#000000" }).jpeg({ quality, chromaSubsampling: "4:4:4" }).toBuffer();
}
