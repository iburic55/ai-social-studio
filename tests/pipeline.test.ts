import { afterAll, beforeAll, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { z } from "zod";
import { createLocalContext, type AppContext } from "@/lib/context";
import { runStage } from "@/lib/ai/orchestrator";
import { MockImageProvider, MockTextProvider } from "@/lib/ai/providers/mock";
import { ProviderError, type TextProvider, type TextRequest } from "@/lib/ai/providers/types";
import { withRetry } from "@/lib/ai/retry";
import { StrategyOutput } from "@/lib/ai/schemas";
import { approveCampaign, updateBrand, updateCampaign, createBrand, createCampaign, createProduct, decideConcept, getGate, reviewCheck, setPublishStatus, updateSlide } from "@/lib/services/domain";
import { importOfficialImage, storeAsset } from "@/lib/services/sources";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { campaignZip } from "@/lib/export/build";
import { slideRenderer } from "@/lib/ai/stages/quality";
import { evaluateGate } from "@/lib/qa/gate";
import { safeFetch } from "@/lib/sources/fetcher";
import { packshotPng, startFixtureServer, tempDataDir } from "./helpers";

const providers = { text: new MockTextProvider(), image: new MockImageProvider() };
let server: Awaited<ReturnType<typeof startFixtureServer>>;
let ctx: AppContext;
let campaignId = "";
let brandId = "";
let productId = "";

beforeAll(async () => {
  process.env.SOURCE_FETCH_ALLOW_PRIVATE = "1";
  server = await startFixtureServer();
  ctx = createLocalContext(tempDataDir());
});
afterAll(async () => {
  await server.close();
});

describe("campaign creation & persistence", () => {
  it("validates and saves brand, product and campaign", async () => {
    await expect(createBrand(ctx, { name: "" })).rejects.toThrow();
    const brand = await createBrand(ctx, { name: "FixtureBrand", website: `${server.base}/`, instagramHandle: "@fixture", brandHashtags: ["#Fixture"], avoidWords: ["čudo"], targetAudience: "Rekreativci", campaignGoal: "Edukacija" });
    brandId = brand.id;
    const product = await createProduct(ctx, brand.id, { name: "Test Whey", url: `${server.base}/product` });
    productId = product.id;
    await expect(createCampaign(ctx, { brandId, name: "X", productIds: ["foreign"] })).rejects.toThrow(/ne pripada/);
    const c = await createCampaign(ctx, { brandId, name: "Test kampanja", productIds: [product.id], brief: { formats: ["feed", "story"], insight: "Publika želi jasne informacije." } });
    campaignId = c.id;
    const reloaded = await ctx.repo.get("campaigns", c.id);
    expect(reloaded?.brief.objective).toBe("Edukacija"); // inherited from brand
    expect(reloaded?.brief.formats).toEqual(["feed", "story"]);
  });

  it("partial updates never wipe fields that were not sent (regression)", async () => {
    const b = await updateBrand(ctx, brandId, { palette: { accent: "#FF8C32" } });
    expect(b.palette.accent).toBe("#FF8C32");
    expect(b.brandHashtags).toEqual(["#Fixture"]);
    expect(b.targetAudience).toBe("Rekreativci");
    await updateBrand(ctx, brandId, { palette: { accent: "#C6F432" } });
    const c = await updateCampaign(ctx, campaignId, { brief: { tone: "Prijateljski" } });
    expect(c?.brief.objective).toBe("Edukacija");
    expect(c?.brief.formats).toEqual(["feed", "story"]);
    expect(c?.brief.tone).toBe("Prijateljski");
  });
});

describe("asset upload", () => {
  it("accepts real images (probed dimensions) and rejects fakes", async () => {
    const a = await storeAsset(ctx, { brandId, kind: "logo", fileName: "logo.png", mimeType: "image/png", data: await packshotPng(), official: true });
    expect([a.width, a.height]).toEqual([600, 800]);
    expect(a.sha256).toHaveLength(64);
    await expect(storeAsset(ctx, { brandId, kind: "packshot", fileName: "x.png", mimeType: "image/png", data: Buffer.from("not an image"), official: true })).rejects.toThrow(/valjana slika/);
    await expect(storeAsset(ctx, { brandId, kind: "packshot", fileName: "x.exe", mimeType: "application/x-msdownload", data: Buffer.from("MZ"), official: true })).rejects.toThrow(/Nepodržan/);
    await expect(storeAsset(ctx, { brandId, kind: "document", fileName: "fake.pdf", mimeType: "application/pdf", data: Buffer.from("hello"), official: false })).rejects.toThrow(/PDF/);
    await ctx.repo.remove("brand_assets", a.id); // keep the text wordmark for the rest of the test
  });
});

describe("AI workflow (mock providers, real orchestration)", () => {
  it("enforces stage dependencies", async () => {
    await expect(runStage(ctx, campaignId, "strategy", {}, providers)).rejects.toThrow(/Najprije dovrši/);
  });

  it("runs every stage, persisting runs, prompts and outputs", async () => {
    for (const s of ["briefing", "brand_research", "product_research"] as const) {
      const r = await runStage(ctx, campaignId, s, {}, providers);
      expect(r.status).toBe("succeeded");
    }
    const product = await ctx.repo.get("products", productId);
    expect(product?.researchStatus).toBe("researched");
    expect(product?.servingSize).toBe("30 g");
    expect(product?.conflicts.length).toBeGreaterThan(0);
    const brand = await ctx.repo.get("brands", brandId);
    // instagram is login-walled → must be reported as a limitation, never as analysed
    expect(brand?.intelligence?.limitations.join(" ")).toMatch(/Instagram/);
    expect(brand?.intelligence?.colorsAndTypography.some((s) => s.kind === "verified_fact" && s.text.includes("#ff8c32"))).toBe(true);
    expect(brand?.intelligence?.mode).toBe("mock");

    await importOfficialImage(ctx, { brandId, productId, url: `${server.base}/img/packshot.png`, productUrl: `${server.base}/product` });

    for (const s of ["strategy", "copywriting", "image_generation", "carousel", "brand_consistency", "qa"] as const) {
      const r = await runStage(ctx, campaignId, s, {}, providers);
      expect(r.status, s).toBe("succeeded");
    }
    const b = await loadCampaignBundle(ctx, campaignId);
    expect(b.concepts).toHaveLength(3);
    expect(new Set(b.concepts.map((c) => c.funnelStage)).size).toBe(3);
    expect(b.concepts.every((c) => c.origin === "mock")).toBe(true);
    expect(b.latestCaptions.size).toBe(3);
    expect(b.slides.some((s) => s.format === "story")).toBe(true);
    expect(b.slides.some((s) => s.productAssetId)).toBe(true);
    expect(b.images.every((i) => i.mode === "mock" && i.provider === "mock")).toBe(true);
    expect(b.prompts.map((p) => p.templateId)).toEqual(expect.arrayContaining(["brand_research", "content_strategy", "copywriting", "image_background"]));
    expect(b.checks.length).toBeGreaterThan(20);
    expect(b.checks.filter((c) => c.category === "dimensions").every((c) => c.status === "PASS")).toBe(true);
    expect(b.runs.filter((r) => r.status === "succeeded")).toHaveLength(9);
  });

  it("re-running one stage only touches that stage and marks downstream stages stale", async () => {
    const before = await loadCampaignBundle(ctx, campaignId);
    const target = before.concepts[1];
    await runStage(ctx, campaignId, "copywriting", { conceptId: target.id }, providers);
    const after = await loadCampaignBundle(ctx, campaignId);
    expect(after.captions.filter((c) => c.conceptId === target.id)).toHaveLength(2);
    expect(after.captions.filter((c) => c.conceptId === before.concepts[0].id)).toHaveLength(1);
    expect(after.campaign.stages.carousel.status).toBe("stale");
    expect(after.campaign.stages.qa.status).toBe("stale");
    expect(after.campaign.stages.strategy.status).toBe("done");
    await runStage(ctx, campaignId, "carousel", {}, providers);
    await runStage(ctx, campaignId, "qa", {}, providers);
  });

  it("slide edits create versions", async () => {
    const b = await loadCampaignBundle(ctx, campaignId);
    const s = b.slides[0];
    const u = await updateSlide(ctx, s.id, { headline: "Novi naslov" });
    expect(u.version).toBe(s.version + 1);
    expect(u.history.at(-1)?.headline).toBe(s.headline);
    expect((await ctx.repo.get("campaigns", campaignId))?.stages.qa.status).toBe("stale");
    await runStage(ctx, campaignId, "qa", {}, providers);
  });
});

describe("AI response validation & retries", () => {
  it("rejects AI output that violates the schema", () => {
    expect(StrategyOutput.safeParse({ concepts: [{ title: "x" }] }).success).toBe(false);
  });

  it("mock provider refuses invalid templates", async () => {
    await expect(new MockTextProvider().generate({ templateId: "t", templateVersion: "1", system: "", user: "", schema: z.object({ a: z.number() }), mock: () => ({ a: "x" }) as never })).rejects.toBeInstanceOf(ProviderError);
  });

  it("retries transient provider errors and records attempts; fails fast on non-retryable", async () => {
    let calls = 0;
    const r = await withRetry(async () => {
      if (++calls < 3) throw new ProviderError("rate limit", true, "rate_limit");
      return "ok";
    }, { baseMs: 1 });
    expect(r).toEqual({ value: "ok", attempts: 3 });
    calls = 0;
    await expect(withRetry(async () => { calls++; throw new ProviderError("bad key", false, "auth"); }, { baseMs: 1 })).rejects.toThrow("bad key");
    expect(calls).toBe(1);
  });

  it("stores a failed run (with the error) when the provider keeps failing", async () => {
    class Flaky implements TextProvider {
      readonly name = "anthropic" as const;
      readonly mode = "live" as const;
      readonly model = "test-model";
      async generate<T>(_r: TextRequest<T>): Promise<never> {
        throw new ProviderError("Anthropic privremena greška poslužitelja.", true, "server");
      }
    }
    await expect(runStage(ctx, campaignId, "copywriting", {}, { text: new Flaky(), image: providers.image })).rejects.toThrow(/privremena/);
    const b = await loadCampaignBundle(ctx, campaignId);
    const failed = b.runs.find((r) => r.stage === "copywriting" && r.status === "failed")!;
    expect(failed.error).toMatch(/privremena/);
    expect(failed.warnings.join(" ")).toMatch(/Pokušaj 2/);
    expect(b.campaign.stages.copywriting.status).toBe("failed");
    // recover
    await runStage(ctx, campaignId, "copywriting", {}, providers);
    await runStage(ctx, campaignId, "carousel", {}, providers);
    await runStage(ctx, campaignId, "qa", {}, providers);
  });
});

describe("QA gate blocks Ready to Publish", () => {
  it("refuses while critical checks are unresolved, allows after human review", async () => {
    await expect(setPublishStatus(ctx, campaignId, { status: "ready_to_publish" })).rejects.toThrow(/Ready to Publish/);
    const b = await loadCampaignBundle(ctx, campaignId);
    for (const c of b.concepts) await decideConcept(ctx, c.id, { decision: "approved", reviewer: "Ana Test" });
    await runStage(ctx, campaignId, "qa", {}, providers);
    let gate = await getGate(ctx, campaignId);
    expect(gate.canPublish).toBe(false);
    // a human resolves every open blocking check with a documented decision
    const fresh = await loadCampaignBundle(ctx, campaignId);
    const open = fresh.checks.filter((c) => c.origin !== "manual" && c.status !== "PASS" && c.severity !== "minor");
    expect(open.length).toBeGreaterThan(0);
    for (const c of open) await reviewCheck(ctx, c.id, { status: "PASS", reviewer: "Ana Test", note: "Provjereno prema službenoj stranici i etiketi." });
    await expect(reviewCheck(ctx, open[0].id, { status: "PASS", reviewer: "", note: "x" })).rejects.toThrow();
    gate = await getGate(ctx, campaignId);
    expect(gate.blockers.join()).toMatch(/završno odobrenje/);
    await approveCampaign(ctx, campaignId, { decision: "approved", reviewer: "Ana Test", role: "Brand manager" });
    gate = await getGate(ctx, campaignId);
    expect(gate.blockers).toEqual([]);
    const c = await setPublishStatus(ctx, campaignId, { status: "ready_to_publish" });
    expect(c.status).toBe("ready_to_publish");
  });

  it("a prohibited claim cannot be overridden by a human", async () => {
    const b = await loadCampaignBundle(ctx, campaignId);
    const concept = b.concepts[0];
    const cap = b.latestCaptions.get(concept.id)!;
    await ctx.repo.insert("captions", { ...cap, id: crypto.randomUUID(), version: cap.version + 1, text: `${cap.text}\nOvaj proizvod garantira rezultate.` });
    await runStage(ctx, campaignId, "qa", {}, providers);
    const after = await loadCampaignBundle(ctx, campaignId);
    const bad = after.checks.find((c) => c.label.startsWith("Zabranjena tvrdnja"))!;
    expect(bad.status).toBe("FAIL");
    await expect(reviewCheck(ctx, bad.id, { status: "PASS", reviewer: "Ana", note: "Mislim da je ok" })).rejects.toThrow(/ne može ručno odobriti/);
    expect(evaluateGate(after.campaign, after.concepts, after.checks, after.approvals).canPublish).toBe(false);
  });
});

describe("export", () => {
  it("builds a ZIP with slides, captions, prompts, QA report, PDF and JSON", async () => {
    const b = await loadCampaignBundle(ctx, campaignId);
    const gate = evaluateGate(b.campaign, b.concepts, b.checks, b.approvals);
    const render = slideRenderer({ ctx, bundle: b });
    const zipBuf = await campaignZip(b, gate, async (s) => (await render(s)).png);
    const zip = await JSZip.loadAsync(zipBuf);
    const names = Object.keys(zip.files);
    expect(names.filter((n) => n.endsWith(".png")).length).toBe(b.slides.length);
    for (const f of ["captions.md", "prompts.md", "qa-report.md", "report.pdf", "project.json"]) expect(names.some((n) => n.endsWith(f))).toBe(true);
    const pdf = await zip.file(names.find((n) => n.endsWith("report.pdf"))!)!.async("nodebuffer");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const json = JSON.parse(await zip.file(names.find((n) => n.endsWith("project.json"))!)!.async("string"));
    expect(json.concepts).toHaveLength(3);
    expect(JSON.stringify(json)).not.toContain("storagePath");
  });

  it("export stage stores the archive and an export record", async () => {
    const r = await runStage(ctx, campaignId, "export", {}, providers);
    const out = r.output as { exportId: string; sizeBytes: number };
    expect(out.sizeBytes).toBeGreaterThan(10_000);
    expect((await ctx.repo.get("exports", out.exportId))?.kind).toBe("zip");
  });
});

describe("source fetching safety", () => {
  it("blocks private addresses unless explicitly allowed, and login-walled platforms", async () => {
    const r = await safeFetch(`${server.base}/`, { userAgent: "t", timeoutMs: 3000 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("blocked");
    const ig = await safeFetch("https://www.instagram.com/gymbeamhr/", { userAgent: "t", timeoutMs: 3000 });
    expect(ig.ok).toBe(false);
    expect((await safeFetch("file:///etc/passwd", { userAgent: "t", timeoutMs: 1000 })).ok).toBe(false);
  });
});
