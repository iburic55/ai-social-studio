import { beforeAll, describe, expect, it } from "vitest";
import { tempDataDir } from "./helpers";

// Route handlers resolve their context from env — point them at a throwaway data dir.
beforeAll(() => {
  process.env.DATA_BACKEND = "local";
  process.env.DATA_DIR = tempDataDir();
  delete process.env.ANTHROPIC_API_KEY;
});

const json = (body: unknown) => new Request("http://test/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("API routes", () => {
  it("reports provider status without leaking keys", async () => {
    process.env.OPENAI_API_KEY = "sk-test-should-not-leak";
    process.env.IMAGE_PROVIDER = "openai";
    const { GET } = await import("@/app/api/system/status/route");
    const res = await GET();
    const text = await res.text();
    expect(text).not.toContain("sk-test");
    expect(JSON.parse(text).image.provider).toBe("openai");
    delete process.env.OPENAI_API_KEY;
    process.env.IMAGE_PROVIDER = "mock";
  });

  it("creates a brand and returns 422 with a readable message on invalid input", async () => {
    const brands = await import("@/app/api/brands/route");
    const bad = await brands.POST(json({ name: "" }), { params: Promise.resolve({}) });
    expect(bad.status).toBe(422);
    const ok = await brands.POST(json({ name: "API Brand", website: "https://example.com" }), { params: Promise.resolve({}) });
    expect(ok.status).toBe(200);
    const brand = await ok.json();
    const campaigns = await import("@/app/api/campaigns/route");
    const c = await campaigns.POST(json({ brandId: brand.id, name: "API kampanja", brief: { objective: "Test", audience: "Svi" } }), { params: Promise.resolve({}) });
    expect(c.status).toBe(200);
    const camp = await c.json();
    const stage = await import("@/app/api/campaigns/[id]/stages/[stage]/route");
    // briefing fails without products → 422 with explanation, persisted as failed run
    const r = await stage.POST(json({}), { params: Promise.resolve({ id: camp.id, stage: "briefing" }) });
    expect(r.status).toBe(422);
    expect((await r.json()).error).toMatch(/Barem jedan proizvod/);
    const unknown = await stage.POST(json({}), { params: Promise.resolve({ id: camp.id, stage: "nope" }) });
    expect(unknown.status).toBe(422);
    const view = await import("@/app/api/campaigns/[id]/route");
    const v = await (await view.GET(new Request("http://test"), { params: Promise.resolve({ id: camp.id }) })).json();
    expect(v.campaign.stages.briefing.status).toBe("failed");
    expect(v.runs[0].status).toBe("failed");
    const missing = await view.GET(new Request("http://test"), { params: Promise.resolve({ id: "does-not-exist" }) });
    expect(missing.status).toBe(404);
  });
});
