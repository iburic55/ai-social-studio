import sharp from "sharp";
import type { Rect } from "@/lib/render/layout";

const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
export const luminance = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrastRatio = (l1: number, l2: number) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

export function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace("#", "");
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

/**
 * Worst-case (10th percentile) WCAG contrast between a text colour and the
 * actual rendered pixels behind a text box (background-only render).
 */
export async function sampleContrast(bgPng: Buffer, region: Rect, textHex: string, canvas: { width: number; height: number }) {
  const left = Math.max(0, Math.floor(region.x));
  const top = Math.max(0, Math.floor(region.y));
  const width = Math.max(1, Math.min(canvas.width - left, Math.ceil(region.w)));
  const height = Math.max(1, Math.min(canvas.height - top, Math.ceil(region.h)));
  const { data, info } = await sharp(bgPng).extract({ left, top, width, height }).resize(32, 32, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [tr, tg, tb] = hexToRgb(textHex);
  const lt = luminance(tr, tg, tb);
  const ratios: number[] = [];
  for (let i = 0; i < data.length; i += info.channels) ratios.push(contrastRatio(lt, luminance(data[i], data[i + 1], data[i + 2])));
  ratios.sort((a, b) => a - b);
  return { worst: ratios[Math.floor(ratios.length * 0.1)], median: ratios[Math.floor(ratios.length / 2)] };
}
