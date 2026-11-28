/**
 * Deterministic slide layout engine.
 *
 * Text is measured with the same TTF files satori renders with, wrapped into
 * explicit lines and auto-fitted. The resulting boxes are rendered verbatim AND
 * consumed by QA (safe margins, readability, overflow, contrast sampling) — so
 * QA checks exactly what is rendered, not an approximation.
 */
import { FORMATS, type FormatKey, type SlideContent, type SlideLayout, type VisualStyle } from "@/lib/domain/schemas";
import { measure, type FontRole } from "./fonts";

export type Rect = { x: number; y: number; w: number; h: number };
export type TextRole = "kicker" | "headline" | "body" | "item" | "itemNumber" | "cta" | "note" | "wordmark" | "counter" | "handle" | "badge";

export type TextBox = Rect & {
  role: TextRole;
  font: FontRole;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  lines: string[];
  color: string;
  align: "left" | "center" | "right";
  overflow: boolean;
  /** pill background (CTA button / badge) */
  background?: string;
  padding?: { x: number; y: number };
};
export type ImageBox = Rect & { role: "packshot" | "logo"; assetId: string; card: boolean };

export type StylePalette = { bg: string; text: string; muted: string; accent: string; accentText: string; card: string; scrim: string };

export type LayoutResult = {
  format: FormatKey;
  width: number;
  height: number;
  safe: Rect;
  palette: StylePalette;
  texts: TextBox[];
  images: ImageBox[];
  warnings: string[];
};

export const SAFE_MARGINS: Record<FormatKey, { top: number; right: number; bottom: number; left: number }> = {
  feed: { top: 72, right: 72, bottom: 72, left: 72 },
  square: { top: 64, right: 64, bottom: 64, left: 64 },
  // Instagram Story UI (profile bar, reply field) covers ~250px top / ~340px bottom.
  story: { top: 250, right: 72, bottom: 340, left: 72 },
};

/** Minimum readable font size (px on the 1080-wide canvas) per role. */
export const MIN_READABLE: Record<TextRole, number> = {
  headline: 56,
  kicker: 24,
  body: 28,
  item: 28,
  itemNumber: 28,
  cta: 30,
  note: 22,
  wordmark: 22,
  counter: 22,
  handle: 22,
  badge: 18,
};

export function paletteFor(style: VisualStyle, brand: { background: string; accent: string; text: string; muted: string }): StylePalette {
  switch (style) {
    case "lime-pop":
      return { bg: brand.accent, text: "#0B0D0C", muted: "#2E3A12", accent: "#0B0D0C", accentText: brand.accent, card: "#F6F7F2", scrim: brand.accent };
    case "mono-minimal":
      return { bg: "#F1F1EC", text: "#0B0D0C", muted: "#4A4F4C", accent: "#0B0D0C", accentText: "#F1F1EC", card: "#FFFFFF", scrim: "#F1F1EC" };
    default:
      return { bg: brand.background, text: brand.text, muted: brand.muted, accent: brand.accent, accentText: "#0B0D0C", card: "#F4F5F1", scrim: brand.background };
  }
}

/* ───────────── text fitting ───────────── */

export function wrapText(font: FontRole, text: string, fontSize: number, maxWidth: number, letterSpacing = 0) {
  const lines: string[] = [];
  let overflowWord = false;
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (measure(font, candidate, fontSize, letterSpacing) <= maxWidth) line = candidate;
      else {
        if (line) lines.push(line);
        line = w;
        if (measure(font, w, fontSize, letterSpacing) > maxWidth) overflowWord = true;
      }
    }
    if (line) lines.push(line);
  }
  return { lines, overflowWord };
}

type FitSpec = { font: FontRole; text: string; max: number; min: number; width: number; maxLines: number; lineHeight: number; letterSpacing?: number; maxHeight?: number };

export function fitText(spec: FitSpec) {
  // 3% safety margin so kerning differences never cause an unexpected extra wrap in satori
  const width = spec.width * 0.97;
  for (let size = spec.max; size >= spec.min; size -= 2) {
    const ls = (spec.letterSpacing ?? 0) * (size / spec.max);
    const { lines, overflowWord } = wrapText(spec.font, spec.text, size, width, ls);
    const h = lines.length * size * spec.lineHeight;
    if (!overflowWord && lines.length <= spec.maxLines && (!spec.maxHeight || h <= spec.maxHeight)) {
      return { fontSize: size, lines, height: h, overflow: false, letterSpacing: ls };
    }
  }
  const ls = (spec.letterSpacing ?? 0) * (spec.min / spec.max);
  const { lines } = wrapText(spec.font, spec.text, spec.min, width, ls);
  return { fontSize: spec.min, lines, height: lines.length * spec.min * spec.lineHeight, overflow: true, letterSpacing: ls };
}

/* ───────────── layout ───────────── */

export type LayoutInput = {
  format: FormatKey;
  content: SlideContent;
  brandName: string;
  handle: string;
  palette: { background: string; accent: string; text: string; muted: string };
  index: number;
  total: number;
  packshot?: { id: string; width: number; height: number; hasAlpha: boolean } | null;
  logo?: { id: string; width: number; height: number } | null;
  hasBackgroundImage: boolean;
  demoLabel?: string;
};

const UPPER_KICKER = (s: string) => s.toUpperCase();

export function computeLayout(input: LayoutInput): LayoutResult {
  const { width, height } = FORMATS[input.format];
  const m = SAFE_MARGINS[input.format];
  const safe: Rect = { x: m.left, y: m.top, w: width - m.left - m.right, h: height - m.top - m.bottom };
  const pal = paletteFor(input.content.style, input.palette);
  const texts: TextBox[] = [];
  const images: ImageBox[] = [];
  const warnings: string[] = [];
  const scale = input.format === "story" ? 1.08 : input.format === "square" ? 0.88 : 1;

  /* chrome: header + footer */
  const headerH = 44;
  if (input.logo) {
    const h = headerH;
    const w = Math.min(280, (input.logo.width / input.logo.height) * h);
    images.push({ role: "logo", assetId: input.logo.id, x: safe.x, y: safe.y, w, h, card: false });
  } else {
    texts.push(mkText("wordmark", "display", input.brandName.toUpperCase(), 30, safe.x, safe.y + 4, safe.w * 0.6, pal.text, "left", 1, 4));
  }
  if (input.total > 1) {
    const label = `${String(input.index + 1).padStart(2, "0")} / ${String(input.total).padStart(2, "0")}`;
    texts.push(mkText("counter", "displayMedium", label, 26, safe.x + safe.w * 0.6, safe.y + 8, safe.w * 0.4, pal.muted, "right", 1, 2));
  }
  const footerH = 40;
  const footerY = safe.y + safe.h - footerH;
  if (input.handle) texts.push(mkText("handle", "bodyStrong", input.handle, 26, safe.x, footerY + 6, safe.w * 0.5, pal.muted, "left", 1));
  if (input.content.showDemoBadge && input.demoLabel) {
    const label = input.demoLabel.toUpperCase();
    const fs = 18;
    const w = measure("bodyStrong", label, fs, 1.5) + 36;
    texts.push({ ...mkText("badge", "bodyStrong", label, fs, safe.x + safe.w - w, footerY + 4, w, pal.text, "center", 1, 1.5), background: "rgba(127,127,127,0.22)", padding: { x: 18, y: 8 }, h: fs + 16 });
  }

  const content: Rect = { x: safe.x, y: safe.y + headerH + 48, w: safe.w, h: safe.h - headerH - footerH - 96 };
  const layout: SlideLayout = input.content.layout;
  const c = input.content;
  const stack: TextBox[] = [];

  const kickerBox = () => {
    if (!c.kicker) return null;
    const f = fitText({ font: "displayMedium", text: UPPER_KICKER(c.kicker), max: 30 * scale, min: 24, width: content.w, maxLines: 2, lineHeight: 1.2, letterSpacing: 3 });
    return box("kicker", "displayMedium", f, content.w, 1.2, pal.accent === pal.bg ? pal.text : pal.accent, "left");
  };
  const bodyBox = (max: number, maxLines: number, align: TextBox["align"] = "left", w = content.w) => {
    if (!c.body) return null;
    const f = fitText({ font: "body", text: c.body, max: max * scale, min: 28, width: w, maxLines, lineHeight: 1.35 });
    return box("body", "body", f, w, 1.35, pal.text, align);
  };

  if (layout === "hero" || layout === "statement" || layout === "cta") {
    let top = content.y;
    if (layout === "hero" && input.packshot) {
      const ph = Math.round(content.h * 0.44);
      const pw = Math.round(Math.min(content.w * 0.62, ph * (input.packshot.width / input.packshot.height) + (input.packshot.hasAlpha ? 0 : 48)));
      images.push({ role: "packshot", assetId: input.packshot.id, x: content.x + content.w - pw, y: content.y, w: pw, h: ph, card: !input.packshot.hasAlpha });
      top = content.y + ph + 40;
    }
    const avail = content.y + content.h - top;
    const k = kickerBox();
    const reservedCta = layout === "cta" && c.ctaText ? 120 : 0;
    const bodyFit = bodyBox(36, layout === "statement" ? 4 : 5, layout === "statement" ? "center" : "left");
    const kH = k ? k.h + 20 : 0;
    const bH = bodyFit ? bodyFit.h + 28 : 0;
    const hFit = fitText({
      font: "display",
      text: c.headline,
      max: (layout === "statement" ? 140 : 128) * scale,
      min: 56,
      width: content.w,
      maxLines: layout === "statement" ? 5 : 4,
      lineHeight: 1.0,
      maxHeight: Math.max(120, avail - kH - bH - reservedCta),
    });
    const head = box("headline", "display", hFit, content.w, 1.0, pal.text, layout === "statement" ? "center" : "left");
    if (k) stack.push(k);
    stack.push(head);
    if (bodyFit) stack.push(bodyFit);
    if (layout === "cta" && c.ctaText) {
      const fs = 34;
      const w = Math.min(content.w, measure("bodyStrong", c.ctaText, fs) + 96);
      stack.push({ ...mkText("cta", "bodyStrong", c.ctaText, fs, content.x, 0, w, pal.accentText, "center", 1), background: pal.accent, padding: { x: 48, y: 26 }, h: fs + 52 });
    }
    placeStack(stack, { ...content, y: top, h: avail }, layout === "statement" ? "center" : "bottom", [20, 28, 40]);
  } else if (layout === "checklist") {
    const k = kickerBox();
    const hFit = fitText({ font: "display", text: c.headline, max: 96 * scale, min: 56, width: content.w, maxLines: 3, lineHeight: 1.0 });
    if (k) stack.push(k);
    stack.push(box("headline", "display", hFit, content.w, 1.0, pal.text, "left"));
    placeStack(stack, content, "top", [20, 20]);
    let y = stack[stack.length - 1].y + stack[stack.length - 1].h + 48;
    const items = c.body.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 5);
    if (c.body.split("\n").filter((s) => s.trim()).length > 5) warnings.push("Checklist podržava najviše 5 stavki; višak nije prikazan.");
    const numW = 96;
    const remaining = content.y + content.h - y;
    const gap = 36;
    const perItem = items.length ? (remaining - gap * (items.length - 1)) / items.length : 0;
    const fits = items.map((it) => fitText({ font: "bodyStrong", text: it, max: 50 * scale, min: 28, width: content.w - numW, maxLines: 3, lineHeight: 1.22, maxHeight: Math.max(60, perItem - 40) }));
    // one shared size so the list reads as a system
    const size = Math.min(...fits.map((f) => f.fontSize));
    items.forEach((it, i) => {
      const f = fitText({ font: "bodyStrong", text: it, max: size, min: Math.min(size, 28), width: content.w - numW, maxLines: 3, lineHeight: 1.22 });
      const numSize = Math.max(36, Math.round(size * 0.95));
      texts.push(mkText("itemNumber", "display", String(i + 1).padStart(2, "0"), numSize, content.x, y + Math.max(0, (size - numSize) * 0.6), numW, pal.accent === pal.bg ? pal.text : pal.accent, "left", 1.1));
      const b = box("item", "bodyStrong", f, content.w - numW, 1.22, pal.text, "left");
      b.x = content.x + numW;
      b.y = Math.round(y);
      texts.push(b);
      y += Math.max(b.h, numSize * 1.1) + gap;
    });
    // vertically centre the whole checklist block (headline + items) in the content area
    const blockTop = stack[0]?.y ?? content.y;
    const free = content.y + content.h - (y - gap) - (blockTop - content.y);
    const shift = Math.max(0, Math.round(free / 2 - (blockTop - content.y)));
    if (shift > 0) {
      stack.forEach((s) => (s.y += shift));
      texts.filter((t) => t.role === "item" || t.role === "itemNumber").forEach((t) => (t.y += shift));
    }
  } else if (layout === "product") {
    let top = content.y;
    if (input.packshot) {
      const ph = Math.round(content.h * 0.5);
      const pw = Math.round(Math.min(content.w, ph * (input.packshot.width / input.packshot.height) + (input.packshot.hasAlpha ? 0 : 64)));
      images.push({ role: "packshot", assetId: input.packshot.id, x: content.x + (content.w - pw) / 2, y: content.y, w: pw, h: ph, card: !input.packshot.hasAlpha });
      top += ph + 44;
    } else {
      warnings.push("Product slajd nema službeni packshot — prikazuje se prazno mjesto za proizvod.");
    }
    const avail = content.y + content.h - top;
    const k = kickerBox();
    const hFit = fitText({ font: "display", text: c.headline, max: 80 * scale, min: 56, width: content.w, maxLines: 2, lineHeight: 1.0 });
    const bFit = c.body ? fitText({ font: "body", text: c.body, max: 32 * scale, min: 28, width: content.w, maxLines: 6, lineHeight: 1.35, maxHeight: avail - hFit.height - 80 }) : null;
    if (k) stack.push(k);
    stack.push(box("headline", "display", hFit, content.w, 1.0, pal.text, "left"));
    if (bFit) stack.push(box("body", "body", bFit, content.w, 1.35, pal.text, "left"));
    placeStack(stack, { ...content, y: top, h: avail }, "top", [16, 24]);
  }
  texts.push(...stack);

  for (const t of texts) if (t.overflow) warnings.push(`Tekst (${t.role}) ne stane u predviđeni prostor ni pri minimalnoj veličini fonta.`);
  return { format: input.format, width, height, safe, palette: pal, texts, images, warnings };
}

function mkText(role: TextRole, font: FontRole, text: string, fontSize: number, x: number, y: number, w: number, color: string, align: TextBox["align"], lineHeight = 1.2, letterSpacing = 0): TextBox {
  return { role, font, fontSize, lineHeight, letterSpacing, lines: [text], color, align, x, y, w, h: fontSize * lineHeight, overflow: false };
}

function box(role: TextRole, font: FontRole, f: ReturnType<typeof fitText>, w: number, lineHeight: number, color: string, align: TextBox["align"]): TextBox {
  return { role, font, fontSize: f.fontSize, lineHeight, letterSpacing: f.letterSpacing, lines: f.lines, color, align, x: 0, y: 0, w, h: f.height, overflow: f.overflow };
}

function placeStack(stack: TextBox[], region: Rect, anchor: "top" | "center" | "bottom", gaps: number[]) {
  const total = stack.reduce((s, b, i) => s + b.h + (i < stack.length - 1 ? (gaps[i] ?? 24) : 0), 0);
  let y = anchor === "top" ? region.y : anchor === "center" ? region.y + (region.h - total) / 2 : region.y + region.h - total;
  if (y < region.y) {
    // content taller than region — mark overflow rather than silently drawing outside the safe area
    stack.forEach((b) => (b.overflow = true));
    y = region.y;
  }
  stack.forEach((b, i) => {
    b.x = b.role === "cta" ? region.x : region.x;
    b.y = Math.round(y);
    y += b.h + (gaps[i] ?? 24);
  });
}
