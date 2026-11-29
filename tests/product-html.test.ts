import { describe, expect, it } from "vitest";
import { researchProductFromHtml, researchProductFromPlainHtml } from "@/lib/research/product";
import { assertProductPageUrl } from "@/lib/services/domain";

// Synthetic page shaped like a shop without JSON-LD (test fixture, not real brand data)
const page = `<!doctype html><html lang="hr"><head><title>Ekološki džem | Jagoda 240 g - Test Brand</title>
<meta name="description" content="Džem od jagoda za kolače i pite.">
<meta property="og:title" content="Ekološki džem | Jagoda 240 g - Test Brand" />
<meta property="og:image" content="https://shop.example/img/dzem-jagoda.png" /></head><body>
<h1>Jagoda</h1><div class="tab-content o-proizvodu"><p>Opis.</p></div>
<div class="tab-content energetska-tablica"><p>Hranjive vrijednosti 100 g</p><table>
<tr><td>Energija</td><td>1040 kJ / 245 kcal</td></tr><tr><td>Masti</td><td>0 g</td></tr>
<tr><td>Ugljikohidrati</td><td>60 g</td></tr><tr><td>od kojih šećeri</td><td>60 g</td></tr><tr><td>Sol</td><td>0.04 g</td></tr></table></div>
<div class="tab-content sastojci"><p>Sastojci: jagoda*, šećer*, pektin.<br><em>*iz ekološkog uzgoja</em></p></div>
<div class='cijena'>3.58 €</div></body></html>`;

describe("product research without JSON-LD", () => {
  it("extracts name, image, description, ingredients, price and the nutrition table with locators", () => {
    expect(researchProductFromHtml(page, "s1", "2026-01-01T00:00:00Z")).toBeNull();
    const r = researchProductFromPlainHtml(page, "s1", "2026-01-01T00:00:00Z")!;
    expect(r.name).toBe("Ekološki džem | Jagoda 240 g");
    expect(r.officialImageUrls).toEqual(["https://shop.example/img/dzem-jagoda.png"]);
    expect(r.description).toContain("jagoda");
    expect(r.composition).toContain("Sastojci: jagoda*, šećer*, pektin.");
    expect(r.price?.amount).toBe(3.58);
    expect(r.nutrition.map((n) => n.nutrient)).toEqual(["Energija", "Masti", "Ugljikohidrati", "od kojih šećeri", "Sol"]);
    expect(r.nutritionScope).toContain("100 g");
    expect(r.facts.every((f) => f.sourceId === "s1" && f.locator.startsWith("HTML"))).toBe(true);
    expect(r.warnings[0]).toMatch(/JSON-LD/);
  });

  it("returns null for pages without a title and official image (not a product page)", () => {
    expect(researchProductFromPlainHtml("<html><body><p>Bok</p></body></html>", "s1", "x")).toBeNull();
  });
});

describe("product URL validation", () => {
  it("rejects images, files and the homepage; accepts product pages", () => {
    expect(() => assertProductPageUrl("https://shop.example/site/assets/nar.png")).toThrow(/sliku/);
    expect(() => assertProductPageUrl("https://shop.example/")).toThrow(/naslovnica/);
    expect(() => assertProductPageUrl("https://shop.example/hr/")).toThrow(/naslovnica/);
    expect(() => assertProductPageUrl("javascript:alert(1)")).toThrow(/nije valjan/);
    expect(() => assertProductPageUrl("https://shop.example/hr/proizvodi/dzemovi/jagoda/")).not.toThrow();
  });
});
