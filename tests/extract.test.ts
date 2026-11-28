import { describe, expect, it } from "vitest";
import { extractFaq, extractMeta, extractProducts, parseNutritionValue } from "@/lib/sources/extract";
import { researchProductFromHtml } from "@/lib/research/product";
import snapshot from "@/lib/demo/gymbeam-snapshot.json";
import { productHtml } from "./helpers";

describe("HTML extraction", () => {
  it("extracts meta tags literally", () => {
    const m = extractMeta(productHtml());
    expect(m.title).toBe("Test Whey | Fixture");
    expect(m.description).toBe("Fixture trgovina za testove.");
    expect(m.themeColor).toBe("#123456");
    expect(m.lang).toBe("hr");
    expect(m.headings).toContain("Test Whey");
  });

  it("extracts JSON-LD product, offers and FAQ", () => {
    const [p] = extractProducts(productHtml());
    expect(p.name).toBe("Test Whey – FixtureBrand");
    expect(p.offers).toHaveLength(2);
    expect(p.offers[0]).toMatchObject({ sku: "1001", price: 29.9, ean: "111" });
    expect(extractFaq(productHtml())[0].answer).toContain("21 g");
  });

  it("parses nutrition rows and rejects non-nutrition values", () => {
    expect(parseNutritionValue("Proteini", "100 g: 74 g; 1 porcija (30 g): 22 g; Dnevna doza (90 g): 67 g; *RDI (90 g): 134 %")).toMatchObject({ per100g: "74 g", perServing: "22 g", perDailyDose: "67 g", rdi: "134 %" });
    expect(parseNutritionValue("Upotreba", "Pomiješajte 1 mjericu s vodom")).toBeNull();
  });
});

describe("product research (deterministic, no AI)", () => {
  it("builds facts with locators, picks the variant the data describes and detects conflicts", () => {
    const r = researchProductFromHtml(productHtml(), "src-1", "2026-01-01T00:00:00Z")!;
    expect(r.selectedVariantSku).toBe("1001"); // EAN 111 = variant described by the page data
    expect(r.servingSize).toBe("30 g");
    expect(r.price).toMatchObject({ amount: 29.9, currency: "EUR", sourceId: "src-1" });
    expect(r.facts.every((f) => f.sourceId === "src-1" && f.locator)).toBe(true);
    // description says 20 g, table + FAQ say 21 g → conflict must be reported, not resolved by guessing
    const c = r.conflicts.find((x) => x.key === "protein_per_serving")!;
    expect(c.values.map((v) => v.value)).toEqual(expect.arrayContaining(["21 g", "20 g"]));
  });

  it("warns when the selected variant is not the one the nutrition data refers to", () => {
    const r = researchProductFromHtml(productHtml(), "s", "2026-01-01T00:00:00Z", "1002")!;
    expect(r.selectedVariantSku).toBe("1002");
    expect(r.warnings[0]).toMatch(/odnose se na varijantu/);
  });

  it("GymBeam snapshot contains the real-world protein conflict (22 g vs 22,5 g vs 22,8 g)", () => {
    const jw = snapshot.products.find((p) => p.key === "just_whey")!;
    const conflict = jw.research.conflicts.find((c) => c.key === "protein_per_serving")!;
    expect(new Set(conflict.values.map((v) => v.value))).toEqual(new Set(["22 g", "22.8 g", "22.5 g"]));
    const cr = snapshot.products.find((p) => p.key === "creatine")!;
    expect(cr.research.servingSize).toBe("5 g");
    expect(cr.research.selectedVariantName).toMatch(/1000 g - bez okusa/);
  });
});
