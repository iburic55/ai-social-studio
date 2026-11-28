import {
  FORMATS,
  type Brand,
  type BrandAsset,
  type Campaign,
  type Caption,
  type CarouselSlide,
  type ContentConcept,
  type GeneratedImage,
  type Product,
  type QACategory,
  type QAStatus,
  type Severity,
  type Source,
} from "@/lib/domain/schemas";
import { MIN_READABLE, type LayoutResult, type TextBox } from "@/lib/render/layout";
import { contrastRatio, hexToRgb, luminance, sampleContrast } from "./contrast";
import { extractClaims, verifyClaims } from "./claims";
import { spellCheck, typographyIssues } from "./spell";

export type CheckDraft = {
  category: QACategory;
  label: string;
  status: QAStatus;
  severity: Severity;
  details: string;
  evidence: string[];
  conceptId: string | null;
  slideId: string | null;
};

export const checkKey = (c: { category: string; conceptId: string | null; slideId: string | null; label: string }) =>
  `${c.category}|${c.conceptId ?? "-"}|${c.slideId ?? "-"}|${c.label}`;

/** Checks a human may NOT override to PASS — the content itself must change. */
export const LOCKED_LABEL_PREFIXES = ["Zabranjena tvrdnja", "Dimenzije"];

export type SlideRender = { png: Buffer; bgPng: Buffer; layout: LayoutResult; width: number; height: number };

export type QABundle = {
  campaign: Campaign;
  brand: Brand;
  concepts: ContentConcept[];
  captions: Map<string, Caption>;
  slides: CarouselSlide[];
  products: Product[];
  assets: BrandAsset[];
  sources: Source[];
  images: GeneratedImage[];
  render: (slide: CarouselSlide) => Promise<SlideRender>;
};

export type QAGroup = "brand" | "content" | "visual";

const NUTRIENT_UNITS = new Set(["g", "mg", "µg", "mcg", "kcal", "kj"]);
const pct = (n: number) => n.toFixed(2);

function slideText(s: CarouselSlide) {
  return [s.kicker, s.headline, s.body, s.ctaText].filter(Boolean).join("\n");
}

export async function runChecks(b: QABundle, groups: QAGroup[] = ["brand", "content", "visual"]): Promise<CheckDraft[]> {
  const out: CheckDraft[] = [];
  const add = (d: Omit<CheckDraft, "evidence"> & { evidence?: string[] }) => out.push({ evidence: [], ...d });
  const activeConcepts = b.concepts.filter((c) => c.status !== "rejected");
  const sourceIds = new Set(b.sources.map((s) => s.id));
  const fetchedIds = new Set(b.sources.filter((s) => s.fetchStatus === "fetched" || s.fetchStatus === "manual").map((s) => s.id));

  for (const concept of activeConcepts) {
    const caption = b.captions.get(concept.id);
    const slides = b.slides.filter((s) => s.conceptId === concept.id).sort((x, y) => x.order - y.order);
    const products = b.products.filter((p) => concept.productIds.includes(p.id));
    const allText = [caption?.text ?? "", ...slides.map(slideText)].join("\n");
    const cid = concept.id;

    /* ───────── content group ───────── */
    if (groups.includes("content")) {
      add({
        category: "approval",
        label: "Odobrenje koncepta",
        status: concept.status === "approved" ? "PASS" : "HUMAN_REVIEW",
        severity: "critical",
        details: concept.status === "approved" ? `Odobrio: ${concept.approvedBy} (${concept.approvedAt})` : "Koncept još nije odobren u fazi Content strategy.",
        conceptId: cid,
        slideId: null,
      });

      if (!caption) add({ category: "cta", label: "Caption postoji", status: "FAIL", severity: "critical", details: "Koncept nema caption — pokreni AI copywriting.", conceptId: cid, slideId: null });
      if (!slides.length) add({ category: "visual_quality", label: "Slajdovi postoje", status: "FAIL", severity: "critical", details: "Koncept nema generiranih slajdova — pokreni Carousel fazu.", conceptId: cid, slideId: null });

      // CTA
      const ctaNorm = concept.cta.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").split(" ").filter(Boolean).slice(0, 3).join(" ");
      const inCaption = Boolean(caption && ctaNorm && caption.text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").includes(ctaNorm));
      const onSlide = slides.some((s) => s.ctaText.trim());
      add({
        category: "cta",
        label: "CTA prisutan",
        status: concept.cta.trim() && (inCaption || onSlide) ? "PASS" : "FAIL",
        severity: "major",
        details: !concept.cta.trim() ? "Koncept nema definiran CTA." : inCaption || onSlide ? `CTA "${concept.cta}" ${inCaption ? "u captionu" : ""}${inCaption && onSlide ? " i " : ""}${onSlide ? "na CTA slajdu" : ""}.` : `CTA "${concept.cta}" nije pronađen ni u captionu ni na slajdovima.`,
        conceptId: cid,
        slideId: null,
      });

      // Claims found in copy
      const verdicts = verifyClaims(extractClaims(allText), products);
      const nutritionVerdicts = verdicts.filter((v) => v.claim.kind === "numeric" && v.claim.numbers.some((n) => NUTRIENT_UNITS.has(n.unit)));
      const otherVerdicts = verdicts.filter((v) => !nutritionVerdicts.includes(v));
      if (!nutritionVerdicts.length) {
        add({ category: "declaration_accuracy", label: "Nutritivne vrijednosti", status: "PASS", severity: "critical", details: "Objava ne navodi nutritivne vrijednosti ni količine sastojaka.", conceptId: cid, slideId: null });
      }
      nutritionVerdicts.forEach((v, i) =>
        add({ category: "declaration_accuracy", label: `Deklaracija #${i + 1}: ${v.claim.text.slice(0, 60)}`, status: v.status, severity: v.severity, details: v.details, evidence: v.evidence, conceptId: cid, slideId: null }),
      );
      otherVerdicts.forEach((v, i) =>
        add({
          category: "claims",
          label: `${v.claim.kind === "prohibited" ? "Zabranjena tvrdnja" : "Tvrdnja"} #${i + 1}: ${v.claim.text.slice(0, 60)}`,
          status: v.status,
          severity: v.severity,
          details: v.details,
          evidence: v.evidence,
          conceptId: cid,
          slideId: null,
        }),
      );
      if (!verdicts.length) add({ category: "claims", label: "Tvrdnje u copyju", status: "PASS", severity: "critical", details: "Nisu pronađene činjenične, zdravstvene, cjenovne ni zabranjene tvrdnje.", conceptId: cid, slideId: null });

      // Claims declared by strategy/copy stage must reference real sources
      concept.claims.forEach((cl, i) => {
        const missing = cl.sourceIds.filter((s) => !sourceIds.has(s));
        const unfetched = cl.sourceIds.filter((s) => sourceIds.has(s) && !fetchedIds.has(s));
        const status: QAStatus = missing.length ? "FAIL" : !cl.sourceIds.length && cl.type !== "general" ? "HUMAN_REVIEW" : unfetched.length ? "HUMAN_REVIEW" : "PASS";
        add({
          category: "claims",
          label: `Izvor tvrdnje: ${cl.text.slice(0, 60)}`,
          status,
          severity: cl.type === "general" ? "minor" : "critical",
          details: missing.length ? `Referencira nepostojeće izvore: ${missing.join(", ")}` : !cl.sourceIds.length ? "Tvrdnja nema izvor." : unfetched.length ? "Izvor nije dohvaćen/provjeren." : "Tvrdnja ima dohvaćen službeni izvor.",
          evidence: cl.sourceIds.map((s) => b.sources.find((x) => x.id === s)?.url ?? s),
          conceptId: cid,
          slideId: null,
        });
      });

      // Spelling
      const extra = [b.brand.name, ...b.brand.name.split(/\s+/), ...products.flatMap((p) => p.name.split(/[\s–-]+/)), ...b.brand.brandHashtags.map((h) => h.replace("#", ""))];
      const spell = await spellCheck(allText, extra);
      const typo = typographyIssues(allText);
      add({
        category: "spelling",
        label: "Pravopis (hunspell hr_HR)",
        status: spell.length ? "HUMAN_REVIEW" : "PASS",
        severity: "minor",
        details: spell.length ? `Riječi kojih nema u rječniku: ${spell.map((s) => `${s.word}${s.suggestions.length ? ` (→ ${s.suggestions.join(", ")})` : ""}`).join("; ")}` : "Sve riječi prepoznate u hrvatskom rječniku ili popisu domenskih pojmova.",
        conceptId: cid,
        slideId: null,
      });
      add({ category: "spelling", label: "Tipografija", status: typo.length ? "HUMAN_REVIEW" : "PASS", severity: "minor", details: typo.length ? typo.join("; ") : "Bez tipografskih grešaka (razmaci, interpunkcija, navodnici).", conceptId: cid, slideId: null });
    }

    /* ───────── brand group ───────── */
    if (groups.includes("brand")) {
      const capText = caption?.text ?? "";
      const tags = [...(caption?.hashtags ?? []), ...(capText.match(/#[\p{L}\p{N}_]+/gu) ?? [])].map((t) => t.toLowerCase());
      const brandTags = b.brand.brandHashtags.map((t) => t.toLowerCase());
      add({
        category: "brand_consistency",
        label: "Brand hashtag",
        status: !brandTags.length ? "HUMAN_REVIEW" : brandTags.some((t) => tags.includes(t)) ? "PASS" : "FAIL",
        severity: "minor",
        details: !brandTags.length ? "Brend nema definirane hashtagove." : `Brand hashtagovi: ${brandTags.join(" ")}`,
        conceptId: cid,
        slideId: null,
      });
      const lower = allText.toLowerCase();
      const hits = b.brand.avoidWords.filter((w) => w && lower.includes(w.toLowerCase()));
      add({ category: "brand_consistency", label: "Zabranjeni izrazi brenda", status: hits.length ? "FAIL" : "PASS", severity: "major", details: hits.length ? `Pronađeno: ${hits.join(", ")}` : `Nijedan od ${b.brand.avoidWords.length} izraza nije korišten.`, conceptId: cid, slideId: null });
      const emoji = (capText.match(/\p{Extended_Pictographic}/gu) ?? []).length;
      add({ category: "brand_consistency", label: "Umjerenost emojija", status: emoji <= 4 ? "PASS" : "HUMAN_REVIEW", severity: "minor", details: `${emoji} emoji u captionu (smjernica ≤ 4).`, conceptId: cid, slideId: null });
      const styles = [...new Set(slides.map((s) => s.style))];
      add({ category: "brand_consistency", label: "Dosljednost stila unutar objave", status: styles.length <= 1 ? "PASS" : "HUMAN_REVIEW", severity: "minor", details: styles.length <= 1 ? `Jedan vizualni stil: ${styles[0] ?? "—"}` : `Miješani stilovi: ${styles.join(", ")}`, conceptId: cid, slideId: null });
    }

    /* ───────── visual group ───────── */
    if (groups.includes("visual")) {
      // product fidelity (per concept)
      for (const p of products) {
        const used = slides.filter((s) => s.productAssetId).map((s) => b.assets.find((a) => a.id === s.productAssetId)).filter((a): a is BrandAsset => Boolean(a));
        const forProduct = used.filter((a) => a.productId === p.id);
        const nonOfficial = used.filter((a) => !a.official);
        if (nonOfficial.length) {
          add({ category: "product_accuracy", label: `Službeni packshot: ${p.name}`, status: "FAIL", severity: "critical", details: `Korišten je asset koji nije označen kao službeni: ${nonOfficial.map((a) => a.fileName).join(", ")}`, conceptId: cid, slideId: null });
        } else if (!forProduct.length) {
          add({ category: "product_accuracy", label: `Prikaz proizvoda: ${p.name}`, status: "HUMAN_REVIEW", severity: "major", details: "Proizvod je u konceptu, ali nijedan slajd ne prikazuje njegov službeni packshot. Dodaj packshot ili ukloni proizvod iz koncepta.", conceptId: cid, slideId: null });
        } else {
          const a = forProduct[0];
          add({
            category: "product_accuracy",
            label: `Vjernost ambalaže: ${p.name}`,
            status: "HUMAN_REVIEW",
            severity: "critical",
            details: `Packshot "${a.fileName}" (${a.sourceUrl ?? "upload"}) koristi se kao nepromijenjen sloj (bez AI generiranja ambalaže). Potrebna ljudska potvrda da etiketa odgovara varijanti "${p.selectedVariantName || p.name}" (SKU ${p.selectedVariantSku || p.sku}).${a.notes ? ` Napomena: ${a.notes}` : ""}`,
            evidence: [a.sha256 ? `sha256 ${a.sha256.slice(0, 16)}…` : a.fileName],
            conceptId: cid,
            slideId: null,
          });
        }
        if (p.conflicts.length) {
          add({ category: "declaration_accuracy", label: `Konflikt izvora: ${p.name}`, status: "HUMAN_REVIEW", severity: "minor", details: p.conflicts.map((c) => `${c.label}: ${c.values.map((v) => v.value).join(" / ")}`).join("; ") + " — vrijednosti se ne smiju navoditi dok brend ne potvrdi.", conceptId: cid, slideId: null });
        }
      }

      const visualNotes = new Map<string, string[]>();
      for (const s of slides) {
        const r = await b.render(s);
        const spec = FORMATS[s.format];
        add({ category: "dimensions", label: `Dimenzije ${s.format}`, status: r.width === spec.width && r.height === spec.height ? "PASS" : "FAIL", severity: "critical", details: `Render ${r.width}×${r.height}, očekivano ${spec.width}×${spec.height}.`, conceptId: cid, slideId: s.id });

        const L = r.layout;
        const outside = [...L.texts, ...L.images].filter((x) => x.x < L.safe.x - 1 || x.y < L.safe.y - 1 || x.x + x.w > L.safe.x + L.safe.w + 1 || x.y + x.h > L.safe.y + L.safe.h + 1);
        const overflow = L.texts.filter((t) => t.overflow);
        add({
          category: "safe_margins",
          label: "Sigurne margine",
          status: outside.length || overflow.length ? "FAIL" : "PASS",
          severity: "major",
          details: outside.length || overflow.length ? `Izvan sigurne zone: ${outside.map((o) => o.role).join(", ") || "—"}; prelijevanje teksta: ${overflow.map((o) => o.role).join(", ") || "—"}` : `Svi elementi unutar sigurne zone (${L.safe.x}px bočno, ${L.safe.y}px gore, ${spec.height - L.safe.y - L.safe.h}px dolje).`,
          conceptId: cid,
          slideId: s.id,
        });

        const small = L.texts.filter((t) => t.fontSize < MIN_READABLE[t.role]);
        const words = s.headline.split(/\s+/).filter(Boolean).length;
        add({
          category: "readability",
          label: "Čitljivost na mobitelu",
          status: small.length ? "FAIL" : words > 10 ? "HUMAN_REVIEW" : "PASS",
          severity: "major",
          details: small.length ? `Premali font: ${small.map((t) => `${t.role} ${t.fontSize.toFixed(0)}px < ${MIN_READABLE[t.role]}px`).join(", ")}` : `Naslov ${words} riječi, min. font ${Math.min(...L.texts.map((t) => t.fontSize)).toFixed(0)}px.${words > 10 ? " Naslov je dug za brzo čitanje." : ""}`,
          conceptId: cid,
          slideId: s.id,
        });

        const contrastLines: string[] = [];
        let worstStatus: QAStatus = "PASS";
        for (const t of L.texts.filter((x) => ["headline", "body", "item", "kicker", "cta", "itemNumber"].includes(x.role))) {
          const need = t.role === "headline" || t.role === "kicker" || t.role === "itemNumber" ? 3 : 4.5;
          let worst: number;
          let median: number;
          if (t.background) {
            const [r1, g1, b1] = hexToRgb(t.color);
            const [r2, g2, b2] = hexToRgb(t.background.startsWith("#") ? t.background : L.palette.accent);
            worst = median = contrastRatio(luminance(r1, g1, b1), luminance(r2, g2, b2));
          } else ({ worst, median } = await sampleContrast(r.bgPng, t as TextBox, t.color, { width: r.width, height: r.height }));
          const st: QAStatus = worst >= need ? "PASS" : median >= need ? "HUMAN_REVIEW" : "FAIL";
          if (st === "FAIL" || (st === "HUMAN_REVIEW" && worstStatus === "PASS")) worstStatus = st;
          contrastLines.push(`${t.role}: ${pct(worst)}:1 (medijan ${pct(median)}:1, prag ${need}:1)`);
        }
        add({ category: "contrast", label: "Kontrast teksta (WCAG)", status: worstStatus, severity: "major", details: contrastLines.join("; ") || "Nema teksta.", conceptId: cid, slideId: s.id });

        const bg = s.backgroundImageId ? b.images.find((i) => i.id === s.backgroundImageId) : null;
        if (bg?.mode === "live") {
          add({ category: "visual_quality", label: "AI pozadina bez proizvoda/teksta", status: "HUMAN_REVIEW", severity: "critical", details: `Pozadinu je generirao ${bg.provider}/${bg.model}. Provjeri da ne sadrži ambalažu, logotipe, tekst ili artefakte.`, conceptId: cid, slideId: s.id });
        }
        visualNotes.set(s.format, [...(visualNotes.get(s.format) ?? []), `${s.order + 1}: ${bg ? (bg.mode === "live" ? "AI pozadina" : "proceduralna pozadina") : "bez pozadine"}${r.layout.warnings.length ? ` (${r.layout.warnings.join(" ")})` : ""}`]);
      }
      for (const [format, notes] of visualNotes) {
        add({
          category: "visual_quality",
          label: `Vizualni pregled (${format})`,
          status: "HUMAN_REVIEW",
          severity: "major",
          details: `Automatika ne može ocijeniti estetiku ni vjernost kompozicije — pregledaj sve slajdove. Slajdovi: ${notes.join("; ")}`,
          conceptId: cid,
          slideId: null,
        });
      }
    }
  }

  /* campaign-level brand checks */
  if (groups.includes("brand")) {
    const intel = b.brand.intelligence;
    const colorFacts = [...(intel?.colorsAndTypography ?? []), ...(intel?.visualIdentity ?? [])].filter((s) => s.kind === "verified_fact" && /#[0-9a-f]{3,6}/i.test(s.text));
    add({
      category: "brand_consistency",
      label: "Paleta kampanje vs. potvrđene boje brenda",
      status: b.brand.palette.confirmedBySource ? "PASS" : "HUMAN_REVIEW",
      severity: "major",
      details: b.brand.palette.confirmedBySource
        ? "Paleta označena kao potvrđena službenim izvorom."
        : `Paleta kampanje (akcent ${b.brand.palette.accent}) nije potvrđena brand bookom.${colorFacts.length ? ` Izvori navode: ${colorFacts.map((c) => c.text).join(" | ")}` : ""} Potrebno odobrenje brenda za kreativni smjer.`,
      conceptId: null,
      slideId: null,
    });
    const logo = b.assets.find((a) => a.kind === "logo" && a.official);
    const logoUsed = logo && b.slides.length > 0;
    add({
      category: "brand_consistency",
      label: "Službeni logotip",
      status: logoUsed ? "PASS" : "HUMAN_REVIEW",
      severity: "minor",
      details: logoUsed ? `Koristi se službeni logo ${logo!.fileName}.` : "Službeni logo nije učitan — vizuali koriste tekstualni wordmark. Učitaj službeni logo u Brand onboarding.",
      conceptId: null,
      slideId: null,
    });
  }
  return out;
}
