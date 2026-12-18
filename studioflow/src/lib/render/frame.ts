/**
 * Shared frame renderer. The SAME code draws the live preview (browser <canvas>)
 * and the exported MP4 frames (server, @napi-rs/canvas → FFmpeg), so what you see
 * in the editor is what you download.
 *
 * Keep this file free of DOM / Node APIs: only Canvas 2D calls.
 */
import type { Brand, Clip, Content, Transition } from "../types";

export type Ctx = CanvasRenderingContext2D;
export type Img = CanvasImageSource & { width: number; height: number };

export interface Assets {
  images: Map<string, Img>; // by mediaId (the derived "work" image; for videos: a poster frame)
  /**
   * Moving video: current frame of a video clip at `sourceTime` (seconds in the source file).
   * Browser: an <video> element; server: a canvas filled by an FFmpeg decoder.
   * Returning null/undefined falls back to the poster image.
   */
  video?: (clip: Clip, sourceTime: number) => Img | null | undefined;
  logo?: Img | null;
  grain?: Img | null; // small noise tile, used as a pattern
}

export const SERIF = '"EB Garamond", Georgia, serif';
export const SANS = 'Inter, "Helvetica Neue", Arial, sans-serif';
export const END_SCREEN_SEC = 2.8;

export interface Segment {
  index: number;
  mediaId: string;
  start: number;
  end: number;
}

export interface Timeline {
  segments: Segment[];
  clipsEnd: number;
  total: number;
}

export function buildTimeline(content: Pick<Content, "clips" | "endScreen" | "type">): Timeline {
  let t = 0;
  const segments = content.clips.map((c, index) => {
    const d = Math.max(0.4, Math.min(12, c.duration || 2));
    const s = { index, mediaId: c.mediaId, start: t, end: t + d };
    t += d;
    return s;
  });
  const end = content.endScreen && content.type !== "carousel" ? END_SCREEN_SEC : 0;
  return { segments, clipsEnd: t, total: t + end };
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function transitionFor(content: Content, boundary: number, segDur: number): { kind: Transition; dur: number } {
  if (content.type === "beforeAfter") {
    return boundary % 2 === 0 ? { kind: "wipe", dur: Math.min(1.4, segDur * 0.6) } : { kind: "fade", dur: Math.min(0.6, segDur * 0.4) };
  }
  const kind = content.transition;
  if (kind === "cut") return { kind, dur: 0 };
  const base = kind === "wipe" ? 0.8 : content.style === "dynamic" ? 0.35 : 0.6;
  return { kind, dur: Math.min(base, segDur * 0.45) };
}

/**
 * Clips visible at time t (current, plus the incoming one during a transition) and the
 * source time each shows. Mirrors drawFrame — used to pre-decode video frames on the server
 * and to keep <video> elements in sync in the browser.
 */
export function activeClips(content: Content, t: number, tl: Timeline = buildTimeline(content)): { clip: Clip; sourceTime: number }[] {
  const segs = tl.segments;
  if (!segs.length || t >= tl.clipsEnd) return [];
  let i = segs.findIndex((s) => t >= s.start && t < s.end);
  if (i < 0) i = segs.length - 1;
  const seg = segs[i];
  const dur = seg.end - seg.start;
  const out = [{ clip: content.clips[i], sourceTime: clipSourceTime(content.clips[i], (t - seg.start) / dur) }];
  const next = segs[i + 1];
  if (next) {
    const tr = transitionFor(content, i, dur);
    if (tr.dur > 0 && t > seg.end - tr.dur) out.push({ clip: content.clips[i + 1], sourceTime: clipSourceTime(content.clips[i + 1], 0) });
  }
  return out.filter((x) => x.clip);
}

const STYLE_MOTION: Record<Content["style"], number> = {
  elegant: 0.06,
  cinematic: 0.08,
  emotional: 0.07,
  modern: 0.05,
  minimal: 0.03,
  dynamic: 0.14,
  trendy: 0.1,
};

/** Draw an image "cover"-fitted into a rect, with Ken Burns scale/pan. */
function drawCover(ctx: Ctx, img: Img, x: number, y: number, w: number, h: number, scale = 1, panX = 0, panY = 0) {
  const iw = img.width;
  const ih = img.height;
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih) * scale;
  const dw = iw * s;
  const dh = ih * s;
  const ox = x + (w - dw) / 2 + panX * (dw - w) * 0.5;
  const oy = y + (h - dh) / 2 + panY * (dh - h) * 0.5;
  ctx.drawImage(img, ox, oy, dw, dh);
}

function photoRect(content: Content, w: number, h: number) {
  if (content.style === "minimal") {
    const m = Math.round(Math.min(w, h) * 0.06);
    return { x: m, y: m, w: w - 2 * m, h: h - 2 * m };
  }
  return { x: 0, y: 0, w, h };
}

/** Source-video time shown by a clip at local progress p (0..1). */
export function clipSourceTime(clip: Clip, p: number) {
  return (clip.trimStart ?? 0) + clamp01(p) * clip.duration;
}

function drawClip(ctx: Ctx, content: Content, assets: Assets, seg: Segment, local: number, w: number, h: number, still: boolean, extraScale = 1) {
  const clip = content.clips[seg.index];
  const frame = clip && assets.video ? assets.video(clip, clipSourceTime(clip, local)) : null;
  if (frame && frame.width) {
    // moving footage: no Ken Burns (the video already moves) — only transition scaling
    const r = photoRect(content, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    drawCover(ctx, frame, r.x, r.y, r.w, r.h, extraScale + 0.0001, 0, 0);
    ctx.restore();
    return;
  }
  const img = assets.images.get(seg.mediaId);
  const r = photoRect(content, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  if (!img) {
    ctx.fillStyle = "#2a241e";
    ctx.fillRect(r.x, r.y, r.w, r.h);
  } else {
    const amt = still ? 0 : STYLE_MOTION[content.style];
    const p = clamp01(local);
    const zoomIn = seg.index % 2 === 0;
    const scale = (zoomIn ? 1 + amt * p : 1 + amt * (1 - p)) * extraScale;
    const dir = [1, -1, 0.5, -0.5][seg.index % 4];
    const panX = still ? 0 : dir * (p - 0.5) * 0.8;
    const panY = still ? 0 : (seg.index % 3 === 1 ? 1 : -1) * (p - 0.5) * 0.4;
    drawCover(ctx, img, r.x, r.y, r.w, r.h, scale + 0.0001, panX, panY);
  }
  ctx.restore();
}

function grade(ctx: Ctx, content: Content, assets: Assets, w: number, h: number, t: number) {
  const s = content.style;
  ctx.save();
  if (s === "elegant" || s === "emotional" || s === "cinematic") {
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, s === "cinematic" ? "rgba(0,0,0,0.5)" : "rgba(20,12,4,0.32)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
  if (s === "elegant") {
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = "rgba(255,196,140,0.22)";
    ctx.fillRect(0, 0, w, h);
  }
  if (s === "emotional") {
    ctx.globalCompositeOperation = "screen";
    const g = ctx.createRadialGradient(w * 0.3, h * 0.25, 0, w * 0.3, h * 0.25, Math.max(w, h) * 0.6);
    g.addColorStop(0, "rgba(255,214,190,0.22)");
    g.addColorStop(1, "rgba(255,214,190,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  if (s === "cinematic") {
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = "rgba(40,90,110,0.25)";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    const bar = Math.round(h * (w < h ? 0.06 : 0.1));
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, bar);
    ctx.fillRect(0, h - bar, w, bar);
  }
  if ((s === "trendy" || s === "cinematic") && assets.grain) {
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = s === "trendy" ? 0.22 : 0.14;
    const pat = ctx.createPattern(assets.grain, "repeat");
    if (pat) {
      const off = Math.floor(t * 8) % 4; // grain moves 8×/s: filmic, but keeps MP4 size sane
      ctx.translate(off * 37, off * 53);
      ctx.fillStyle = pat;
      ctx.fillRect(-200, -200, w + 400, h + 400);
    }
  }
  ctx.restore();
  if (s === "minimal") {
    // frame already drawn by photoRect; add a hairline
    const r = photoRect(content, w, h);
    ctx.save();
    ctx.strokeStyle = "rgba(0,0,0,0.08)";
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    ctx.restore();
  }
}

function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxW && line) {
        out.push(line);
        line = word;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

export function drawText(
  ctx: Ctx,
  content: Pick<Content, "style">,
  brand: Brand,
  text: string,
  opts: { w: number; h: number; position: "top" | "center" | "bottom"; size: "sm" | "md" | "lg"; font: "serif" | "sans"; alpha?: number; rise?: number; color?: string },
) {
  const { w, h } = opts;
  const base = Math.min(w, h);
  const serif = opts.font === "serif";
  const k = { sm: 0.05, md: 0.072, lg: 0.1 }[opts.size] * (serif ? 1.05 : 1);
  const px = Math.round(base * k);
  const trendy = content.style === "trendy" || content.style === "dynamic";
  const weight = serif ? 600 : trendy ? 700 : 600;
  const family = serif ? SERIF : SANS;
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.font = `${weight} ${px}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const shown = !serif && (content.style === "modern" || trendy) ? text.toUpperCase() : text;
  const lines = wrap(ctx, shown, w * 0.82);
  const lh = px * (serif ? 1.08 : 1.18);
  const blockH = lh * lines.length;
  const anchor = opts.position === "top" ? h * 0.16 : opts.position === "center" ? h * 0.5 : h * (w < h ? 0.74 : 0.8);
  let y = anchor - blockH / 2 + lh / 2 + (opts.rise ?? 0) * px * 0.5;
  for (const line of lines) {
    const tw = ctx.measureText(line).width;
    if (trendy) {
      ctx.fillStyle = brand.colorAccent;
      const padX = px * 0.35;
      const padY = px * 0.18;
      ctx.beginPath();
      ctx.roundRect(w / 2 - tw / 2 - padX, y - lh / 2 - padY / 2 + px * 0.06, tw + padX * 2, lh + padY, px * 0.15);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
    } else {
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = px * 0.35;
      ctx.shadowOffsetY = px * 0.04;
      ctx.fillStyle = opts.color ?? "#ffffff";
    }
    ctx.fillText(line, w / 2, y);
    y += lh;
  }
  ctx.restore();
}

function drawLogo(ctx: Ctx, content: Content, brand: Brand, assets: Assets, w: number, h: number, alpha = 0.92) {
  const pad = Math.round(Math.min(w, h) * 0.055);
  const top = content.logoPosition.startsWith("top");
  const left = content.logoPosition.endsWith("left");
  const cinematicBar = content.style === "cinematic" ? Math.round(h * (w < h ? 0.06 : 0.1)) : 0;
  const safeTop = (w < h ? h * 0.05 : 0) + cinematicBar;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (assets.logo && assets.logo.width) {
    const lw = Math.min(w, h) * 0.2;
    const lh = (assets.logo.height / assets.logo.width) * lw;
    const x = left ? pad : w - pad - lw;
    const y = top ? pad + safeTop : h - pad - lh - cinematicBar;
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = lw * 0.06;
    ctx.drawImage(assets.logo, x, y, lw, lh);
  } else {
    const px = Math.round(Math.min(w, h) * 0.038);
    ctx.font = `600 ${px}px ${SERIF}`;
    ctx.textBaseline = top ? "top" : "bottom";
    ctx.textAlign = left ? "left" : "right";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = px * 0.4;
    ctx.fillStyle = "#ffffff";
    const name = brand.studioName.replace(/\s+photography$/i, "");
    ctx.fillText(name, left ? pad : w - pad, top ? pad + safeTop : h - pad - cinematicBar);
  }
  ctx.restore();
}

export function drawEndScreen(ctx: Ctx, brand: Brand, assets: Assets, w: number, h: number, p: number) {
  const base = Math.min(w, h);
  ctx.save();
  ctx.globalAlpha = clamp01(p * 2.2);
  ctx.fillStyle = brand.colorDark;
  ctx.fillRect(0, 0, w, h);
  const rise = (1 - ease(clamp01(p * 1.6))) * base * 0.03;
  let y = h * 0.4 + rise;
  if (assets.logo && assets.logo.width) {
    const lw = base * 0.34;
    const lh = (assets.logo.height / assets.logo.width) * lw;
    ctx.drawImage(assets.logo, w / 2 - lw / 2, y - lh, lw, lh);
    y += base * 0.06;
  } else {
    ctx.font = `600 ${Math.round(base * 0.085)}px ${brand.headingFont === "serif" ? SERIF : SANS}`;
    ctx.fillStyle = brand.colorLight;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(brand.studioName.replace(/\s+photography$/i, ""), w / 2, y);
    y += base * 0.05;
  }
  ctx.fillStyle = brand.colorAccent;
  ctx.fillRect(w / 2 - base * 0.05, y, base * 0.1, Math.max(2, base * 0.003));
  y += base * 0.09;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = brand.colorLight;
  ctx.font = `500 ${Math.round(base * 0.074)}px ${brand.headingFont === "serif" ? SERIF : SANS}`;
  for (const line of wrap(ctx, brand.endScreenTitle, w * 0.8)) {
    ctx.fillText(line, w / 2, y);
    y += base * 0.08;
  }
  ctx.font = `500 ${Math.round(base * 0.04)}px ${SANS}`;
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  y += base * 0.01;
  ctx.fillText(brand.endScreenSubtitle, w / 2, y);
  y += base * 0.1;
  ctx.font = `600 ${Math.round(base * 0.038)}px ${SANS}`;
  ctx.fillStyle = brand.colorAccent;
  const contact = [brand.website, brand.instagram, brand.phone].filter(Boolean).join("   ·   ");
  for (const line of wrap(ctx, contact, w * 0.86)) {
    ctx.fillText(line, w / 2, y);
    y += base * 0.05;
  }
  ctx.restore();
}

/** Draw the frame at time `t` (seconds). */
export function drawFrame(ctx: Ctx, w: number, h: number, content: Content, brand: Brand, assets: Assets, t: number, opts: { still?: boolean; timeline?: Timeline } = {}) {
  const tl = opts.timeline ?? buildTimeline(content);
  const still = !!opts.still;
  ctx.save();
  ctx.fillStyle = content.style === "minimal" ? "#ffffff" : brand.colorDark;
  ctx.fillRect(0, 0, w, h);

  const segs = tl.segments;
  if (segs.length) {
    const tt = Math.min(t, tl.clipsEnd - 0.0001);
    let i = segs.findIndex((s) => tt >= s.start && tt < s.end);
    if (i < 0) i = segs.length - 1;
    const seg = segs[i];
    const dur = seg.end - seg.start;
    const local = (tt - seg.start) / dur;
    const next = segs[i + 1];
    const tr = next && !still ? transitionFor(content, i, dur) : { kind: "cut" as Transition, dur: 0 };
    const inTr = tr.dur > 0 && tt > seg.end - tr.dur;

    if (!inTr) {
      drawClip(ctx, content, assets, seg, local, w, h, still);
    } else {
      const p = ease(clamp01((tt - (seg.end - tr.dur)) / tr.dur));
      const nLocal = 0;
      switch (tr.kind) {
        case "fade":
          drawClip(ctx, content, assets, seg, local, w, h, still);
          ctx.save();
          ctx.globalAlpha = p;
          drawClip(ctx, content, assets, next!, nLocal, w, h, still);
          ctx.restore();
          break;
        case "slide":
          ctx.save();
          ctx.translate(-p * w, 0);
          drawClip(ctx, content, assets, seg, local, w, h, still);
          ctx.restore();
          ctx.save();
          ctx.translate((1 - p) * w, 0);
          drawClip(ctx, content, assets, next!, nLocal, w, h, still);
          ctx.restore();
          break;
        case "zoom":
          drawClip(ctx, content, assets, seg, local, w, h, still, 1 + p * 0.25);
          ctx.save();
          ctx.globalAlpha = p;
          drawClip(ctx, content, assets, next!, nLocal, w, h, still, 1.18 - p * 0.18);
          ctx.restore();
          break;
        case "wipe": {
          drawClip(ctx, content, assets, seg, local, w, h, still);
          const x = p * w;
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, x, h);
          ctx.clip();
          drawClip(ctx, content, assets, next!, nLocal, w, h, still);
          ctx.restore();
          ctx.save();
          ctx.fillStyle = brand.colorAccent;
          ctx.fillRect(x - Math.max(2, w * 0.004), 0, Math.max(3, w * 0.008), h);
          ctx.restore();
          break;
        }
        default:
          drawClip(ctx, content, assets, seg, local, w, h, still);
      }
    }
    grade(ctx, content, assets, w, h, t);

    // text layers
    for (const layer of content.textLayers) {
      if (!layer.text.trim()) continue;
      if (still) {
        const mid = (seg.start + seg.end) / 2;
        if (!(mid >= layer.start && mid < layer.end)) continue;
        drawText(ctx, content, brand, layer.text, { w, h, position: layer.position, size: layer.size, font: layer.font });
        continue;
      }
      if (t < layer.start || t >= layer.end) continue;
      const fadeIn = clamp01((t - layer.start) / 0.4);
      const fadeOut = clamp01((layer.end - t) / 0.35);
      const a = Math.min(fadeIn, fadeOut);
      drawText(ctx, content, brand, layer.text, { w, h, position: layer.position, size: layer.size, font: layer.font, alpha: a, rise: 1 - ease(fadeIn) });
    }

    if (content.showLogo) drawLogo(ctx, content, brand, assets, w, h);
  }

  if (!still && t >= tl.clipsEnd && tl.total > tl.clipsEnd) {
    drawEndScreen(ctx, brand, assets, w, h, (t - tl.clipsEnd) / (tl.total - tl.clipsEnd));
  }
  ctx.restore();
}

/** Static carousel slide `index` (0-based). index === clips.length → end slide. */
export function drawSlide(ctx: Ctx, w: number, h: number, content: Content, brand: Brand, assets: Assets, index: number) {
  const tl = buildTimeline(content);
  if (index >= tl.segments.length) {
    drawEndScreen(ctx, brand, assets, w, h, 1);
    return;
  }
  const seg = tl.segments[index];
  drawFrame(ctx, w, h, content, brand, assets, seg.start + 0.001, { still: true, timeline: tl });
}

/** Reel cover (shown in the Instagram grid). */
export function drawCoverImage(ctx: Ctx, w: number, h: number, content: Content, brand: Brand, assets: Assets) {
  const mediaId = content.coverMediaId ?? content.clips[0]?.mediaId;
  ctx.fillStyle = brand.colorDark;
  ctx.fillRect(0, 0, w, h);
  const img = mediaId ? assets.images.get(mediaId) : undefined;
  if (img) drawCover(ctx, img, 0, 0, w, h);
  const g = ctx.createLinearGradient(0, h * 0.45, 0, h);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  if (content.coverText?.trim()) {
    drawText(ctx, content, brand, content.coverText, { w, h, position: "center", size: "lg", font: brand.headingFont });
  }
}
