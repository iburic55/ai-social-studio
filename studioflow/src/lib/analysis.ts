import type { PhotoScore } from "./types";

/**
 * Honest local heuristic photo score: sharpness (Laplacian variance) and exposure
 * (mean luminance vs. mid-grey, clipping penalty). Input: greyscale pixels 0..255.
 *
 * FUTURE: a vision model (faces, closed eyes, emotion, composition, duplicates).
 */
export function scoreGrey(lumBytes: Uint8Array | Uint8ClampedArray, width: number, height: number): PhotoScore {
  const n = width * height;
  let sum = 0;
  let clipped = 0;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const l = lumBytes[i] / 255;
    lum[i] = l;
    sum += l;
    if (l < 0.02 || l > 0.98) clipped++;
  }
  const mean = sum / n;
  let s1 = 0;
  let s2 = 0;
  let k = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const v = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - width] - lum[i + width];
      s1 += v;
      s2 += v * v;
      k++;
    }
  const variance = k ? s2 / k - (s1 / k) ** 2 : 0;
  const sharpness = Math.round(Math.min(100, Math.sqrt(Math.max(0, variance)) * 700));
  const exposure = Math.round(Math.max(0, Math.min(100, 100 - Math.abs(mean - 0.48) * 170 - (clipped / n) * 120)));
  const total = Math.round(sharpness * 0.45 + exposure * 0.55);
  return { sharpness, exposure, total };
}
