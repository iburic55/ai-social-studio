import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { activeClips, buildTimeline, clipSourceTime, drawFrame, END_SCREEN_SEC } from "@/lib/render/frame";
import { scoreGrey } from "@/lib/analysis";
import { formatDims, DEFAULT_BRAND } from "@/lib/catalog";
import { detect } from "@/server/media";
import { planContent } from "@/server/ai/plan";
import { captionsDemo } from "@/server/ai/captions";
import { makeCanvas } from "@/server/render/canvas";
import type { Content, Media, Project } from "@/lib/types";

const project: Project = { id: "p_test", name: "Test", category: "family", mediaOrder: [], createdAt: 0, updatedAt: 0 };
const media = (i: number, total = 50, favorite = false): Media => ({
  id: "m" + i,
  projectId: "p_test",
  kind: "photo",
  name: `${i}.jpg`,
  mime: "image/jpeg",
  size: 1,
  width: 100,
  height: 100,
  favorite,
  score: { sharpness: total, exposure: total, total },
  keys: { original: "o", work: "w", thumb: "t" },
  createdAt: i,
});

describe("file type detection (magic bytes)", () => {
  it("recognises supported formats and rejects others", async () => {
    const jpg = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).jpeg().toBuffer();
    const png = await sharp({ create: { width: 4, height: 4, channels: 4, background: "#fff" } }).png().toBuffer();
    const webp = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).webp().toBuffer();
    expect(detect(jpg)?.mime).toBe("image/jpeg");
    expect(detect(png)?.mime).toBe("image/png");
    expect(detect(webp)?.mime).toBe("image/webp");
    expect(detect(Buffer.from("\x00\x00\x00\x18ftypisom0000", "latin1"))?.kind).toBe("video");
    expect(detect(Buffer.from("ID3\x04\x00\x00", "latin1"))?.kind).toBe("audio");
    expect(detect(Buffer.from("not an image at all"))).toBeNull();
    expect(detect(Buffer.from("\x00\x00\x00\x18ftypheic0000", "latin1"))).toBeNull(); // HEIC not supported yet
  });
});

describe("timeline", () => {
  it("sums clip durations and appends the end screen", () => {
    const tl = buildTimeline({ type: "reel", endScreen: true, clips: [{ id: "a", mediaId: "1", duration: 2 }, { id: "b", mediaId: "2", duration: 3 }] });
    expect(tl.segments.map((s) => [s.start, s.end])).toEqual([[0, 2], [2, 5]]);
    expect(tl.clipsEnd).toBe(5);
    expect(tl.total).toBe(5 + END_SCREEN_SEC);
  });
  it("carousels have no end-screen time", () => {
    expect(buildTimeline({ type: "carousel", endScreen: true, clips: [{ id: "a", mediaId: "1", duration: 2 }] }).total).toBe(2);
  });
});

describe("formats", () => {
  it("produces even, correctly-oriented dimensions", () => {
    expect(formatDims("9:16", 1920)).toEqual({ w: 1080, h: 1920 });
    expect(formatDims("4:5", 1350)).toEqual({ w: 1080, h: 1350 });
    expect(formatDims("1:1", 1080)).toEqual({ w: 1080, h: 1080 });
    expect(formatDims("16:9", 1920)).toEqual({ w: 1920, h: 1080 });
  });
});

describe("photo score", () => {
  it("ranks a sharp, well exposed image above a flat dark one", () => {
    const w = 64, h = 64;
    const sharp = new Uint8Array(w * h).map((_, i) => ((i % w) + Math.floor(i / w)) % 2 ? 200 : 60);
    const dark = new Uint8Array(w * h).fill(4);
    expect(scoreGrey(sharp, w, h).total).toBeGreaterThan(scoreGrey(dark, w, h).total);
  });
});

describe("reel planner", () => {
  const brand = { ...DEFAULT_BRAND };
  it("opens with the best photo and keeps the rest in story order", () => {
    const m = [media(1, 40), media(2, 90), media(3, 50), media(4, 60)];
    const c = planContent({ project, media: m, type: "reel", style: "elegant", format: "9:16", brand });
    expect(c.clips.map((x) => x.mediaId)).toEqual(["m2", "m1", "m3", "m4"]);
    expect(c.textLayers.length).toBeGreaterThan(0);
    expect(c.coverMediaId).toBe("m2");
  });
  it("keeps stories under ~15 s", () => {
    const c = planContent({ project, media: [...Array(8)].map((_, i) => media(i)), type: "story", style: "emotional", format: "9:16", brand });
    expect(buildTimeline(c).clipsEnd).toBeLessThanOrEqual(14.5);
  });
  it("before/after uses pairs and labels", () => {
    const c = planContent({ project, media: [media(1), media(2), media(3)], type: "beforeAfter", style: "modern", format: "4:5", brand });
    expect(c.clips).toHaveLength(2);
    expect(c.textLayers.map((t) => t.text)).toEqual(["Prije", "Poslije"]);
  });
});

describe("demo captions", () => {
  it("returns Croatian and English sets with hashtags and booking CTA", () => {
    const content = { type: "reel" } as Content;
    const hr = captionsDemo({ content, project, brand: { ...DEFAULT_BRAND }, lang: "hr" });
    const en = captionsDemo({ content, project, brand: { ...DEFAULT_BRAND }, lang: "en" });
    expect(hr.source).toBe("demo");
    expect(hr.hashtags.every((t) => t.startsWith("#") && !t.includes(" "))).toBe(true);
    expect(hr.cta).toContain("bless-lens.biz.hr");
    expect(en.cta).toMatch(/book/i);
  });
});

describe("shared frame renderer (server canvas)", () => {
  it("draws every style without throwing and fills the frame", () => {
    const { ctx } = makeCanvas(108, 192);
    for (const style of ["elegant", "cinematic", "emotional", "modern", "minimal", "dynamic", "trendy"] as const) {
      const c = planContent({ project, media: [media(1), media(2)], type: "reel", style, format: "9:16", brand: { ...DEFAULT_BRAND } });
      for (const t of [0.1, 2.4, 4.9, 6.5]) drawFrame(ctx, 108, 192, c, { ...DEFAULT_BRAND }, { images: new Map() }, t);
    }
    const px = ctx.getImageData(54, 96, 1, 1).data;
    expect(px[3]).toBe(255);
  });
});

describe("video clips", () => {
  const vid = (i: number, durationSec: number, hasAudio = true): Media => ({
    ...media(i),
    kind: "video",
    name: `${i}.mp4`,
    mime: "video/mp4",
    durationSec,
    hasAudio,
    keys: { original: "o", thumb: "t", preview: "p" },
  });

  it("plans video clips within the footage, with trim and audio flags", () => {
    const c = planContent({ project, media: [media(1), vid(2, 8), vid(3, 2, false), media(4)], type: "reel", style: "elegant", format: "9:16", brand: { ...DEFAULT_BRAND } });
    for (const clip of c.clips) {
      const m = [vid(2, 8), vid(3, 2, false)].find((v) => v.id === clip.mediaId);
      if (!m) continue;
      expect((clip.trimStart ?? 0) + clip.duration).toBeLessThanOrEqual(m.durationSec! + 1e-9);
      expect(clip.audio).toBe(m.hasAudio);
    }
  });

  it("maps timeline time to source time, including the incoming clip in a transition", () => {
    const content = {
      type: "reel",
      style: "elegant",
      transition: "fade",
      endScreen: true,
      clips: [
        { id: "a", mediaId: "m1", duration: 3, trimStart: 1 },
        { id: "b", mediaId: "m2", duration: 2, trimStart: 4 },
      ],
    } as Content;
    const tl = buildTimeline(content);
    expect(clipSourceTime(content.clips[0], 0.5)).toBeCloseTo(2.5);
    expect(activeClips(content, 1.5, tl)).toEqual([{ clip: content.clips[0], sourceTime: 2.5 }]);
    const mid = activeClips(content, 2.9, tl);
    expect(mid.map((x) => x.clip.id)).toEqual(["a", "b"]);
    expect(mid[1].sourceTime).toBe(4);
    expect(activeClips(content, 4, tl)[0].sourceTime).toBeCloseTo(5);
    expect(activeClips(content, tl.clipsEnd + 0.5, tl)).toEqual([]);
  });
});
