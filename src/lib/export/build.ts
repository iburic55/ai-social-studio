import JSZip from "jszip";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import sharp from "sharp";
import { FORMATS, type CarouselSlide } from "@/lib/domain/schemas";
import type { CampaignBundle } from "@/lib/services/bundle";
import { effectiveChecks, type GateResult } from "@/lib/qa/gate";
import { readFont } from "@/lib/render/fonts";

export type SlideRenderer = (slide: CarouselSlide) => Promise<Buffer>;

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

export function disclaimer(b: CampaignBundle) {
  return b.campaign.isDemo
    ? b.campaign.demoDisclaimer || "DEMONSTRACIJSKI SADRŽAJ — nije odobren od brenda i ne smije se objaviti kao službena kampanja."
    : "Sadržaj generiran uz AI pomoć. Objava je dopuštena tek nakon prolaska QA blokada i završnog ljudskog odobrenja.";
}

export function captionsDoc(b: CampaignBundle) {
  const lines = [`# Captioni — ${b.campaign.name}`, "", `> ${disclaimer(b)}`, ""];
  for (const c of b.concepts.filter((x) => x.status !== "rejected")) {
    const cap = b.latestCaptions.get(c.id);
    lines.push(`## ${c.order + 1}. ${c.title}`, "", `**Funnel:** ${c.funnelStage} · **Format:** ${c.format} · **Status:** ${c.status}`, `**CTA:** ${c.cta}`, "");
    if (cap) lines.push("### Caption", "", cap.text, "", `**Hashtagovi:** ${cap.hashtags.join(" ")}`, "", `**Alt tekst:** ${cap.altText}`, "", `_Verzija ${cap.version} · izvor: ${cap.origin} · ${cap.createdAt}_`, "");
    else lines.push("_Caption još nije generiran._", "");
    const slides = b.slides.filter((s) => s.conceptId === c.id && s.format === (b.campaign.brief.formats[0] ?? "feed"));
    if (slides.length) {
      lines.push("### Tekst na slajdovima", "");
      slides.forEach((s) => lines.push(`${s.order + 1}. **${s.headline}**${s.kicker ? ` _(${s.kicker})_` : ""}${s.body ? ` — ${s.body.replace(/\n/g, " / ")}` : ""}${s.ctaText ? ` [CTA: ${s.ctaText}]` : ""}`));
      lines.push("");
    }
  }
  return lines.join("\n");
}

export function promptsDoc(b: CampaignBundle) {
  const lines = [`# Promptovi — ${b.campaign.name}`, "", "Svaki prompt je spremljen s ID-om predloška, verzijom, providerom i modelom radi ponovljivosti.", ""];
  for (const p of [...b.prompts].sort((x, y) => x.createdAt.localeCompare(y.createdAt))) {
    const concept = b.concepts.find((c) => c.id === p.conceptId);
    lines.push(`## ${p.stage} · ${p.templateId}@${p.templateVersion}${concept ? ` · ${concept.title}` : ""}`, "", `Provider: **${p.provider}** · model: \`${p.model}\` · ${p.createdAt}`, "");
    if (p.system) lines.push("**System:**", "", "```", p.system, "```", "");
    lines.push("**User:**", "", "```", p.user, "```", "");
  }
  return lines.join("\n");
}

export function qaReportDoc(b: CampaignBundle, gate: GateResult) {
  const eff = effectiveChecks(b.checks);
  const lines = [
    `# QA izvještaj — ${b.campaign.name}`,
    "",
    `> ${disclaimer(b)}`,
    "",
    `**Ready to publish:** ${gate.canPublish ? "DA" : "NE"} · PASS ${gate.counts.PASS} · FAIL ${gate.counts.FAIL} · HUMAN REVIEW ${gate.counts.HUMAN_REVIEW}`,
    "",
  ];
  if (gate.blockers.length) lines.push("## Blokade", "", ...gate.blockers.map((x) => `- ${x}`), "");
  for (const c of [null, ...b.concepts]) {
    const rows = eff.filter((x) => x.conceptId === (c?.id ?? null));
    if (!rows.length) continue;
    lines.push(`## ${c ? c.title : "Kampanja"}`, "", "| Status | Ozbiljnost | Kategorija | Provjera | Detalji |", "|---|---|---|---|---|");
    rows.forEach((r) =>
      lines.push(`| ${r.status.replace("_", " ")} | ${r.severity} | ${r.category} | ${r.label.replace(/\|/g, "/")}${r.slideId ? ` (slajd ${(b.slides.find((s) => s.id === r.slideId)?.order ?? 0) + 1}, ${b.slides.find((s) => s.id === r.slideId)?.format})` : ""} | ${r.details.replace(/\|/g, "/").replace(/\n/g, " ")}${r.overriddenBy ? ` — ručno: ${r.overriddenBy.reviewer}: ${r.overriddenBy.details}` : ""} |`),
    );
    lines.push("");
  }
  return lines.join("\n");
}

/** Never ship local filesystem paths (they reveal user names) inside exported artefacts. */
const redactPaths = (json: string) => json.replace(/(?:[A-Za-z]:)?(?:\\{1,2}|\/)(?:Users|home)(?:\\{1,2}|\/)[^"'\s]+/g, "<lokalna-putanja>");

export function projectJson(b: CampaignBundle, gate?: GateResult) {
  return redactPaths(projectJsonRaw(b, gate));
}

function projectJsonRaw(b: CampaignBundle, gate?: GateResult) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      schema: "ai-social-studio/project@2",
      disclaimer: disclaimer(b),
      gate,
      campaign: b.campaign,
      brand: b.brand,
      products: b.products,
      sources: b.sources,
      assets: b.assets.map(({ storagePath: _s, ...a }) => a),
      concepts: b.concepts,
      captions: b.captions,
      slides: b.slides,
      generatedImages: b.images.map(({ storagePath: _s, ...i }) => i),
      prompts: b.prompts,
      qualityChecks: b.checks,
      approvals: b.approvals,
      stageRuns: b.runs.map(({ input: _i, ...r }) => r),
    },
    null,
    2,
  );
}

/* ───────────── PDF ───────────── */

const C = { ink: rgb(0.07, 0.08, 0.08), muted: rgb(0.4, 0.42, 0.41), lime: rgb(0.45, 0.6, 0.02), red: rgb(0.75, 0.15, 0.12), amber: rgb(0.75, 0.5, 0.05), green: rgb(0.15, 0.55, 0.25) };

function wrap(font: PDFFont, text: string, size: number, width: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(/\s+/)) {
      const cand = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(cand, size) > width && line) {
        out.push(line);
        line = w;
      } else line = cand;
    }
    out.push(line);
  }
  return out;
}

export async function pdfReport(b: CampaignBundle, gate: GateResult, render: SlideRenderer) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  // Inter breaks when subset by pdf-lib (missing glyphs) — embed it whole
  const regular = await doc.embedFont(readFont("Inter_400Regular.ttf"), { subset: false });
  const bold = await doc.embedFont(readFont("SpaceGrotesk_700Bold.ttf"), { subset: true });
  const W = 595, H = 842, M = 48;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const text = (t: string, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number; indent?: number } = {}) => {
    const size = o.size ?? 10;
    const font = o.font ?? regular;
    for (const line of wrap(font, t, size, W - 2 * M - (o.indent ?? 0))) {
      if (y < M + size) newPage();
      page.drawText(line, { x: M + (o.indent ?? 0), y: y - size, size, font, color: o.color ?? C.ink });
      y -= size * 1.4;
    }
    y -= o.gap ?? 4;
  };

  text("AI SOCIAL STUDIO · CAMPAIGN REPORT", { size: 9, color: C.muted });
  text(b.campaign.name, { size: 24, font: bold, gap: 8 });
  text(`${b.brand.name} · ${b.brand.instagramHandle} · izvezeno ${new Date().toLocaleString("hr-HR")}`, { color: C.muted, gap: 10 });
  text(disclaimer(b), { size: 10, font: bold, color: b.campaign.isDemo ? C.red : C.ink, gap: 12 });
  text(`Ready to publish: ${gate.canPublish ? "DA" : "NE"}  ·  PASS ${gate.counts.PASS} · FAIL ${gate.counts.FAIL} · HUMAN REVIEW ${gate.counts.HUMAN_REVIEW}`, { font: bold, color: gate.canPublish ? C.green : C.amber, gap: 8 });
  gate.blockers.slice(0, 18).forEach((x) => text(`• ${x}`, { size: 8.5, indent: 8, gap: 1 }));
  if (gate.blockers.length > 18) text(`… i još ${gate.blockers.length - 18} blokada (vidi qa-report.md)`, { size: 8.5, color: C.muted });
  y -= 8;
  text("Brief", { size: 14, font: bold });
  const br = b.campaign.brief;
  [["Cilj", br.objective], ["Publika", br.audience], ["Insight", br.insight], ["Ograničenja", br.constraints], ["Formati", br.formats.join(", ")]].forEach(([k, v]) => v && text(`${k}: ${v}`, { size: 9.5 }));
  y -= 6;
  text("Proizvodi i izvori", { size: 14, font: bold });
  b.products.forEach((p) => {
    text(`${p.name} — ${p.selectedVariantName || "varijanta nije odabrana"} (SKU ${p.selectedVariantSku || p.sku})`, { size: 9.5, font: bold, gap: 1 });
    text(`${p.url} · istraženo ${p.researchedAt ?? "—"} · konflikti: ${p.conflicts.map((c) => c.label).join(", ") || "nema"}`, { size: 8.5, color: C.muted });
  });

  const fmt = b.campaign.brief.formats[0] ?? "feed";
  for (const c of b.concepts.filter((x) => x.status !== "rejected")) {
    newPage();
    text(`KONCEPT ${c.order + 1} · ${c.funnelStage.toUpperCase()} · ${c.status.toUpperCase()}`, { size: 9, color: C.lime });
    text(c.title, { size: 20, font: bold, gap: 6 });
    [["Cilj", c.marketingObjective], ["Publika", c.targetAudience], ["Kreativni koncept", c.creativeConcept], ["Hook", c.hook], ["Ključna poruka", c.keyMessage], ["CTA", c.cta], ["KPI (hipoteza)", c.kpi], ["Vizualni koncept", c.visualConcept]].forEach(([k, v]) => text(`${k}: ${v}`, { size: 9.5, gap: 2 }));
    const slides = b.slides.filter((s) => s.conceptId === c.id && s.format === fmt).sort((x, z) => x.order - z.order);
    if (slides.length) {
      y -= 6;
      const thumbW = (W - 2 * M - 3 * 8) / 4;
      const thumbH = thumbW * (FORMATS[fmt].height / FORMATS[fmt].width);
      if (y - thumbH < M) newPage();
      let x = M;
      for (const s of slides.slice(0, 8)) {
        const png = await render(s);
        const small = await sharp(png).resize(Math.round(thumbW * 3)).jpeg({ quality: 82 }).toBuffer();
        const img = await doc.embedJpg(small);
        if (x + thumbW > W - M + 1) {
          x = M;
          y -= thumbH + 10;
          if (y - thumbH < M) newPage();
        }
        page.drawImage(img, { x, y: y - thumbH, width: thumbW, height: thumbH });
        x += thumbW + 8;
      }
      y -= thumbH + 14;
    }
    const cap = b.latestCaptions.get(c.id);
    if (cap) {
      text("Caption", { size: 12, font: bold });
      text(cap.text, { size: 9 });
      text(`Alt: ${cap.altText}`, { size: 8.5, color: C.muted });
    }
    const eff = effectiveChecks(b.checks).filter((x) => x.conceptId === c.id);
    if (eff.length) {
      text("QA", { size: 12, font: bold });
      eff.slice(0, 40).forEach((r) => text(`${r.status.replace("_", " ")} · ${r.severity} · ${r.label}`, { size: 8.5, color: r.status === "PASS" ? C.green : r.status === "FAIL" ? C.red : C.amber, gap: 0 }));
    }
  }
  return Buffer.from(await doc.save());
}

/* ───────────── ZIP ───────────── */

export async function campaignZip(b: CampaignBundle, gate: GateResult, render: SlideRenderer) {
  const zip = new JSZip();
  const root = zip.folder(slug(b.campaign.name) || "kampanja")!;
  root.file("README.txt", `${b.campaign.name}\n${disclaimer(b)}\n\nSadržaj:\n- slides/<koncept>/<format>/NN.png — finalni vizuali\n- captions.md, prompts.md, qa-report.md, report.pdf, project.json\n`);
  for (const c of b.concepts.filter((x) => x.status !== "rejected")) {
    for (const s of b.slides.filter((x) => x.conceptId === c.id).sort((x, z) => x.order - z.order)) {
      root.file(`slides/${String(c.order + 1).padStart(2, "0")}-${slug(c.title)}/${s.format}/${String(s.order + 1).padStart(2, "0")}.png`, await render(s));
    }
  }
  root.file("captions.md", captionsDoc(b));
  root.file("prompts.md", promptsDoc(b));
  root.file("qa-report.md", qaReportDoc(b, gate));
  root.file("project.json", projectJson(b, gate));
  root.file("report.pdf", await pdfReport(b, gate, render));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
