/**
 * Procedural backdrop generator used by the MOCK image provider.
 * Produces abstract, on-brand sports-tech backgrounds (light trails, grid, glow)
 * from a seed. It contains no product, packaging or text by construction.
 */
import { Resvg } from "@resvg/resvg-js";
import { sha256 } from "@/lib/util/ids";

function rng(seed: string) {
  let h = parseInt(sha256(seed).slice(0, 8), 16) || 1;
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 100000) / 100000;
  };
}

export type BackdropVariant = "trails" | "grid" | "glow";

export function backdropSvg(opts: { seed: string; width: number; height: number; bg: string; accent: string; variant?: BackdropVariant }) {
  const r = rng(opts.seed);
  const { width: W, height: H, bg, accent } = opts;
  const variant: BackdropVariant = opts.variant ?? (["trails", "grid", "glow"] as const)[Math.floor(r() * 3)];
  const parts: string[] = [];
  parts.push(`<rect width="${W}" height="${H}" fill="${bg}"/>`);
  // big soft glows
  for (let i = 0; i < 3; i++) {
    const cx = (0.15 + r() * 0.8) * W;
    const cy = (0.05 + r() * 0.6) * H;
    const rad = (0.25 + r() * 0.35) * W;
    parts.push(`<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${rad.toFixed(0)}" fill="${accent}" opacity="${(0.08 + r() * 0.1).toFixed(2)}" filter="url(#blur)"/>`);
  }
  if (variant === "grid" || variant === "glow") {
    const step = Math.round(W / (10 + Math.floor(r() * 6)));
    for (let x = 0; x <= W; x += step) parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#ffffff" stroke-opacity="0.04" stroke-width="1"/>`);
    for (let y = 0; y <= H; y += step) parts.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#ffffff" stroke-opacity="0.04" stroke-width="1"/>`);
  }
  if (variant === "trails" || variant === "glow") {
    const n = 6 + Math.floor(r() * 6);
    const angle = -18 - r() * 20;
    for (let i = 0; i < n; i++) {
      const y = (r() * 1.2 - 0.1) * H;
      const w = 2 + r() * 10;
      const len = (0.4 + r() * 0.9) * W;
      const x = r() * W - len / 2;
      parts.push(
        `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${len.toFixed(0)}" height="${w.toFixed(1)}" rx="${(w / 2).toFixed(1)}" fill="url(#trail)" opacity="${(0.25 + r() * 0.6).toFixed(2)}" transform="rotate(${angle.toFixed(1)} ${W / 2} ${H / 2})"/>`,
      );
    }
  }
  // grain-like dots
  for (let i = 0; i < 140; i++) {
    parts.push(`<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(r() * 1.6).toFixed(1)}" fill="#ffffff" opacity="${(r() * 0.12).toFixed(2)}"/>`);
  }
  // vignette
  parts.push(`<rect width="${W}" height="${H}" fill="url(#vignette)"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${Math.round(W / 9)}"/></filter>
<linearGradient id="trail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${accent}" stop-opacity="0"/><stop offset="0.7" stop-color="${accent}" stop-opacity="0.9"/><stop offset="1" stop-color="#ffffff" stop-opacity="1"/></linearGradient>
<radialGradient id="vignette" cx="0.5" cy="0.45" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient>
</defs>
${parts.join("\n")}
</svg>`;
}

export function renderBackdropPng(opts: Parameters<typeof backdropSvg>[0]): Buffer {
  const svg = backdropSvg(opts);
  return Buffer.from(new Resvg(svg, { fitTo: { mode: "original" } }).render().asPng());
}
