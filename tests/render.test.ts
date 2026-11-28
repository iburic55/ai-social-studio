import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { FORMATS, type SlideContent } from "@/lib/domain/schemas";
import { computeLayout, MIN_READABLE } from "@/lib/render/layout";
import { renderSlide, toJpeg } from "@/lib/render/render";
import { renderBackdropPng } from "@/lib/render/backdrop";
import { packshotPng } from "./helpers";

const content = (over: Partial<SlideContent> = {}): SlideContent => ({ layout: "hero", kicker: "Vodič", headline: "Protein, bez kompliciranja.", body: "Tri stvari koje vrijedi provjeriti prije kupnje.", ctaText: "", productAssetId: null, backgroundImageId: null, style: "editorial-dark", showDemoBadge: true, ...over });
const pal = { background: "#0B0D0C", accent: "#C6F432", text: "#FFFFFF", muted: "#A3A9A6" };

describe("layout engine", () => {
  for (const format of ["feed", "square", "story"] as const) {
    it(`keeps every element inside the ${format} safe area with readable font sizes`, () => {
      for (const layout of ["hero", "statement", "checklist", "product", "cta"] as const) {
        const L = computeLayout({ format, content: content({ layout, body: layout === "checklist" ? "Prva\nDruga\nTreća" : "Kratak tekst.", ctaText: "Saznaj više" }), brandName: "Brand", handle: "@brand", palette: pal, index: 0, total: 3, packshot: { id: "p", width: 600, height: 800, hasAlpha: false }, hasBackgroundImage: false, demoLabel: "Demo" });
        expect(L.width).toBe(FORMATS[format].width);
        for (const b of [...L.texts, ...L.images]) {
          expect(b.x).toBeGreaterThanOrEqual(L.safe.x - 1);
          expect(b.y).toBeGreaterThanOrEqual(L.safe.y - 1);
          expect(b.x + b.w).toBeLessThanOrEqual(L.safe.x + L.safe.w + 1);
          expect(b.y + b.h).toBeLessThanOrEqual(L.safe.y + L.safe.h + 1);
        }
        for (const t of L.texts) expect(t.fontSize).toBeGreaterThanOrEqual(MIN_READABLE[t.role]);
      }
    });
  }
  it("flags overflow instead of shrinking text below the readable minimum", () => {
    const L = computeLayout({ format: "square", content: content({ headline: "Ovo je namjerno predugačak naslov ".repeat(12) }), brandName: "B", handle: "", palette: pal, index: 0, total: 1, hasBackgroundImage: false });
    expect(L.texts.some((t) => t.role === "headline" && t.overflow)).toBe(true);
    expect(L.warnings.join()).toMatch(/ne stane/);
  });
});

describe("slide rendering", () => {
  it("renders exact Instagram dimensions with packshot layer and Croatian diacritics", async () => {
    const bg = renderBackdropPng({ seed: "t", width: 1024, height: 1536, bg: "#0B0D0C", accent: "#C6F432" });
    for (const format of ["feed", "square", "story"] as const) {
      const r = await renderSlide({ format, content: content({ headline: "Čvrsta rutina, šest ćudljivih žena, đak" }), brandName: "Brand", handle: "@brand", palette: pal, index: 0, total: 1, packshot: { id: "p", data: await packshotPng(), mimeType: "image/png" }, background: { data: bg, mimeType: "image/png" } });
      const meta = await sharp(r.png).metadata();
      expect([meta.width, meta.height]).toEqual([FORMATS[format].width, FORMATS[format].height]);
      expect(r.layout.images.find((i) => i.role === "packshot")).toBeTruthy();
    }
  });
  it("converts to JPEG", async () => {
    const r = await renderSlide({ format: "square", content: content(), brandName: "B", handle: "", palette: pal, index: 0, total: 1 });
    const jpg = await toJpeg(r.png);
    expect((await sharp(jpg).metadata()).format).toBe("jpeg");
  });
});
