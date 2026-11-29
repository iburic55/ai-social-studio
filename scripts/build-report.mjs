/**
 * Builds deliverables/<brand>/Upute_i_osvrt.pdf from docs/upute-i-osvrt.html + real run data.
 *   node scripts/build-report.mjs deliverables/gymbeam "4 h"
 * Needs Google Chrome or Microsoft Edge (headless print-to-PDF).
 */
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const out = path.resolve(process.argv[2] ?? "deliverables/gymbeam");
const activeWork = process.argv[3] ?? "";
const state = JSON.parse(readFileSync(path.join(out, "recipe-state.json"), "utf8"));
// local app DB if present, otherwise the exported campaign (paket/<name>/project.json) + brand-fit rationale from faze/07b
const dbPath = path.resolve(process.env.DATA_DIR || "data", "db.json");
const loadDb = () => {
  if (existsSync(dbPath)) return JSON.parse(readFileSync(dbPath, "utf8"));
  const pk = path.join(out, "paket");
  const p = JSON.parse(readFileSync(path.join(pk, readdirSync(pk)[0], "project.json"), "utf8"));
  const fitPath = path.join(out, "faze", "07b_obrazlozenje.json");
  const fit = existsSync(fitPath) ? JSON.parse(readFileSync(fitPath, "utf8")) : [];
  const concepts = p.concepts.map((c) => ({ ...c, brandFit: c.brandFit ?? fit.find((f) => f.conceptId === c.id)?.brandFit }));
  return { campaigns: [p.campaign], content_concepts: concepts, captions: p.captions, stage_runs: p.stageRuns, quality_checks: p.qualityChecks, generated_images: p.generatedImages, prompts: p.prompts };
};
const db = loadDb();
const inputs = JSON.parse(readFileSync(path.join(out, "faze", "00_ulazi.json"), "utf8"));
const analysis = JSON.parse(readFileSync(path.join(out, "faze", "01_brand_analiza.json"), "utf8"));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const campaign = db.campaigns.find((c) => c.id === state.campaignId);
const concepts = db.content_concepts.filter((c) => c.campaignId === campaign.id).sort((a, b) => a.order - b.order);
const latestCap = (id) => db.captions.filter((c) => c.conceptId === id).sort((a, b) => b.version - a.version)[0];
const runs = db.stage_runs.filter((r) => r.campaignId === campaign.id);
const lastQa = runs.filter((r) => r.stage === "qa" && r.status === "succeeded").sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
const checks = db.quality_checks.filter((q) => q.campaignId === campaign.id && (q.runId === lastQa?.id || q.origin === "manual"));
const images = db.generated_images.filter((i) => i.campaignId === campaign.id);

// slides on disk (export package)
const pkg = path.join(out, "paket");
const pkgDir = existsSync(pkg) ? path.join(pkg, readdirSync(pkg)[0]) : null;
const slideFiles = (i, fmt) => {
  if (!pkgDir) return [];
  const dir = path.join(pkgDir, "slides");
  const conceptDir = readdirSync(dir).find((d) => d.startsWith(String(i + 1).padStart(2, "0")));
  if (!conceptDir || !existsSync(path.join(dir, conceptDir, fmt))) return [];
  return readdirSync(path.join(dir, conceptDir, fmt)).filter((f) => f.endsWith(".png")).sort().map((f) => path.join(dir, conceptDir, fmt, f));
};

const FUNNEL = { awareness: "svijest", consideration: "razmatranje", conversion: "konverzija", retention: "zadržavanje", engagement: "angažman" };
const FORMAT = { carousel: "karusel", single: "jedna slika", story: "story" };
const posts = concepts
  .map((c, i) => {
    const cap = latestCap(c.id);
    const fmt = campaign.brief.formats[0] ?? "feed";
    const feed = slideFiles(i, fmt);
    const story = slideFiles(i, "story");
    const thumbs = (files, w) => files.map((f) => `<img src="${pathToFileURL(f).href}" style="width:${w}mm;border-radius:1.2mm;margin:0 1.2mm 1.2mm 0;vertical-align:top">`).join("");
    const short = (t, n) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")}…` : t);
    return `<div class="post">
  <b class="t">${i + 1}. ${esc(c.title)}</b>
  <div class="muted"><b>${esc(FORMAT[c.format] ?? c.format)}</b> · ${feed.length} feed + ${story.length} story · funnel: ${esc(FUNNEL[c.funnelStage] ?? c.funnelStage)}</div>
  <div style="margin:0.8mm 0"><b>Cilj:</b> ${esc(short(c.marketingObjective, 120))}</div>
  <div><b>Koncept:</b> ${esc(short(c.creativeConcept, 110))}</div>
  <div style="margin-top:0.6mm"><b>Zašto za brend:</b> ${esc(short(c.brandFit || "", 170))}</div>
  <div style="margin-top:1mm">${thumbs(feed.slice(0, 3), 16)}${thumbs(story.slice(0, 1), 9)}</div>
  <div class="cap">${esc(short(cap?.text ?? "", 230))}
<span style="color:#c2570c">${esc((cap?.hashtags ?? []).slice(0, 6).join(" "))}</span></div>
</div>`;
  })
  .join("\n");

const cnt = (s) => checks.filter((q) => q.status === s).length;
const failed = checks.filter((q) => q.status === "FAIL").slice(0, 3).map((q) => esc(q.label)).join("; ");
const qa = `${checks.length} automatskih provjera: <b>${cnt("PASS")} PASS</b>, ${cnt("HUMAN_REVIEW")} HUMAN REVIEW, ${cnt("FAIL")} FAIL${failed ? ` (npr. ${failed})` : ""}. Provjeravaju se dimenzije, safe zone, kontrast, pravopis, tvrdnje prema izvorima, zabranjeni izrazi, hashtagovi i CTA. AI pregled smije samo prijaviti problem, a HUMAN REVIEW odlučuje čovjek.`;

const aiPal = analysis.suggestion.palette;
const human = inputs.recipe.brand.paletteOverride ?? {};
const refinement = `<b>Paleta (zapisano kao pravilo recepta).</b> AI istraživanje točno je pronašlo službeni <code>theme-color #ff8c32</code>, ali je predložilo bijelu podlogu (<code>${esc(aiPal.background)}</code>). Na njoj se bijela ambalaža Just Wheya i Kreatina gubila, a slajdovi su djelovali isprano. Postavio sam tamnu podlogu <code>${esc(human.background)}</code>, a akcent je ostao službeni <code>${esc(human.accent)}</code>. Odluka je u <code>recipe/gymbeam.json → paletteOverride</code>, pa se ponavlja automatski.<br>
<b>Copy.</b> Besplatni model je u caption ubacio ID-eve izvora i meta-rečenice („sastojci nisu navedeni…”), a konceptu o kreatinu dodijelio Just Whey. Dodao sam pravila u prompt (<code>COPY_RULES</code>, v2.1.0), čišćenje ID-eva i meta-rečenica te dodjelu proizvoda prema tekstu koncepta. QA je označio ćiriličnu riječ „обери” i naziv „100% Kreatin - GymBeam”. Ispravci su u <code>humanEdits</code>, a svaka izmjena je nova verzija (<code>faze/10b_ljudska_dorada.json</code>). AI pozadinu s licem zamijenilo je pravilo „bez ljudi”.`;

const timings = state.timings ?? {};
const waitS = Math.round(Object.entries(timings).filter(([k]) => !k.endsWith("_run1")).reduce((a, [, v]) => a + v, 0) / 1000);
const time = `${activeWork ? `<b>Aktivni rad: ${esc(activeWork)}</b> (recept, aplikacija, provjera izvora, pregled i dorada). ` : ""}<b>Čekanje na generiranje</b> (zadnje puno pokretanje, mjereno): ~${Math.round(waitS / 60)} min, gotovo sve na besplatne AI pozive (~45 s po odgovoru, 30–90 s po slici). S besplatnim Gemini ili Groq ključem tekstualne faze traju nekoliko sekundi.`;

const textRun = runs.filter((r) => r.stage === "copywriting" && r.status === "succeeded").sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
const lastOk = (st) => runs.filter((r) => r.stage === st && r.status === "succeeded").sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
const byStage = [["brand_research", "brand research"], ["strategy", "strategija"], ["copywriting", "copywriting"], ["qa", "AI QA pregled"]]
  .map(([k, l]) => {
    const r = lastOk(k);
    if (!r) return null;
    const pm = db.prompts.filter((p) => p.campaignId === campaign.id && r.promptIds?.includes?.(p.id)).map((p) => p.model);
    return `${l}: <code>${esc(r.provider.replace(/^rules\+/, ""))} · ${esc(r.model || pm[0] || "")}</code>`;
  })
  .filter(Boolean);
// one line per distinct provider·model ("brand research, strategija, copywriting: pollinations · gpt-…")
const byModel = new Map();
for (const item of byStage) {
  const [label, model] = item.split(": ");
  byModel.set(model, [...(byModel.get(model) ?? []), label]);
}
const byStageText = [...byModel].map(([m, ls]) => `${ls.join(", ")}: ${m}`).join("; ");
const imgModels = [...new Set(images.map((i) => i.model.replace(/ - .*$/, "")))].join(", ");
const igPath = path.join(out, "faze", "01b_instagram_analiza.json");
const igj = existsSync(igPath) ? JSON.parse(readFileSync(igPath, "utf8")) : null;
const ig = igj?.analysis;
const cut = (t, n) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")}…` : t);
const instagram = ig
  ? `<div class="box" style="font-size:7.1pt"><b>Izvor:</b> <a href="${esc(igj.source)}">${esc(igj.source)}</a>, javna link-in-bio stranica brenda (24 objave s captionom i poveznicom), te ljudska vizualna zapažanja sa snimke (<code>faze/01b_instagram_linkinbio.jpg</code>). ${esc(ig.summary)} <b>Boje:</b> ${esc(ig.colors.join(", "))}. <b>Primjeri:</b> ${ig.examples.slice(0, 3).map((e) => `objava ${e.post}: ${esc(cut(e.observation, 60))}`).join("; ")}.<br><b>Naše objave u odnosu na profil:</b> ${esc(cut(ig.fitWithPlannedPosts, 330))}</div>`
  : `<p class="muted">Instagram analiza nije provedena (nema materijala u receptu).</p>`;
let html = readFileSync(path.resolve("docs/upute-i-osvrt.html"), "utf8")
  .replace("{{TEXT_MODEL}}", `po fazi (iz zapisa izvođenja): ${byStageText}. Bez ključa radi Pollinations. Lanac rezervi je Gemini Flash → Flash-Lite → Groq → Pollinations, a opcionalno je i Claude.`)
  .replace("{{IMAGE_MODEL}}", `${esc(inputs.providers.image.label)} → AI Horde (Stable Diffusion) → proceduralno. U predanim objavama: <code>${esc(imgModels)}</code>`)
  .replace("{{POSTS}}", posts)
  .replace("{{QA}}", qa)
  .replace("{{REFINEMENT}}", refinement)
  .replace("{{TIME}}", time)
  .replace("{{INSTAGRAM}}", instagram);
const htmlPath = path.join(out, "Upute_i_osvrt.html");
writeFileSync(htmlPath, html);

const browsers = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/opt/pw-browsers/chromium/chrome-linux/chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
const exe = browsers.find((b) => existsSync(b));
if (!exe) {
  console.log(`HTML spreman: ${htmlPath} (Chrome/Edge nije pronađen za PDF)`);
} else {
  const pdf = path.join(out, "Upute_i_osvrt.pdf");
  execFileSync(exe, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${pdf}`, "--allow-file-access-from-files", pathToFileURL(htmlPath).href], { stdio: "ignore", timeout: 120_000 });
  // the HTML references local file:// paths — keep only the PDF in the deliverable
  if (!process.argv.includes("--keep-html")) unlinkSync(htmlPath);
  console.log(`PDF: ${pdf}`);
}
