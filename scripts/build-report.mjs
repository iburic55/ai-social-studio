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
const db = JSON.parse(readFileSync(path.resolve(process.env.DATA_DIR || "data", "db.json"), "utf8"));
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
    return `<div style="break-inside:avoid;margin-bottom:3mm;border:0.3mm solid #e3e5e4;border-radius:2mm;padding:2.5mm 3mm">
  <div style="font-weight:700;font-size:10.5pt">Objava ${i + 1}: ${esc(c.title)}</div>
  <div class="muted" style="font-size:8.6pt;margin-bottom:1.5mm">Format: <b>${esc(FORMAT[c.format] ?? c.format)}</b> (${feed.length} ${fmt === "feed" ? "feed 1080×1350" : fmt} + ${story.length} story 1080×1920) · Funnel: ${esc(FUNNEL[c.funnelStage] ?? c.funnelStage)} · Cilj: ${esc(c.marketingObjective)}</div>
  <div style="font-size:8.6pt;margin-bottom:1.5mm"><b>Obrazloženje:</b> ${esc(c.creativeConcept)} <b>Hook:</b> ${esc(c.hook)} · <b>CTA:</b> ${esc(c.cta)} · <b>KPI:</b> ${esc(c.kpi)}</div>
  <div>${thumbs(feed, 27)}${thumbs(story, 15.2)}</div>
  <div style="font-size:8.4pt;white-space:pre-wrap;background:#f7f7f6;border-radius:1.2mm;padding:1.6mm 2.2mm;margin-top:0.8mm">${esc(cap?.text)}\n<span style="color:#c2570c">${esc((cap?.hashtags ?? []).join(" "))}</span></div>
  <div class="muted" style="font-size:8pt;margin-top:1mm">Alt tekst: ${esc(cap?.altText)}</div>
</div>`;
  })
  .join("\n");

const cnt = (s) => checks.filter((q) => q.status === s).length;
const failed = checks.filter((q) => q.status === "FAIL").slice(0, 3).map((q) => esc(q.label)).join("; ");
const qa = `${checks.length} automatskih provjera: <b>${cnt("PASS")} PASS</b>, ${cnt("HUMAN_REVIEW")} HUMAN REVIEW, ${cnt("FAIL")} FAIL${failed ? ` (npr. ${failed})` : ""}. Provjere obuhvaćaju dimenzije, safe zone, kontrast (WCAG na stvarnim pikselima), pravopis (hunspell hr_HR), tvrdnje i deklaracije prema izvorima, zabranjene izraze, hashtagove i CTA, uz AI pregled koji smije samo prijaviti problem. HUMAN REVIEW i FAIL stavke odlučuje čovjek u fazi QA, a „Ready to Publish” ostaje blokiran dok se ne riješe.`;

const aiPal = analysis.suggestion.palette;
const human = inputs.recipe.brand.paletteOverride ?? {};
const refinement = `<b>(1) Paleta.</b> AI istraživanje je točno pronašlo službeni <code>theme-color #ff8c32</code>, ali je predložilo bijelu podlogu (<code>${esc(aiPal.background)}</code> / tekst <code>${esc(aiPal.text)}</code>). U prvom pokretanju bijela ambalaža Just Wheya i Kreatina gubila se na bijelom, a slajdovi su djelovali isprano. Ručno sam postavio tamnu podlogu <code>${esc(human.background)}</code>, a akcent je ostao službeni <code>${esc(human.accent)}</code>. Odluka je zapisana u <code>recipe/gymbeam.json → paletteOverride</code> pa se ponavlja automatski.
<b>(2) Copy.</b> U prvom pokretanju besplatni model je u caption ubacio ID-jeve izvora i meta-rečenice („sastojci za recept nisu navedeni pa ih ne dodajemo napamet”), konceptu o kreatinu dodijelio Just Whey, a naslovni slajdovi nisu imali packshot. Dodao sam pravila u prompt (<code>COPY_RULES</code>, predložak v2.1.0) i determinističku doradu: uklanjanje ID-jeva i meta-rečenica, dodjelu proizvoda prema tekstu koncepta i packshot na naslovnom kadru. Jednu AI pozadinu s licem osobe u fokusu zamijenio sam pravilom „bez ljudi”, jer zadatak traži dosljedan identitet osoba kroz kadrove.
<b>(3) Ljudski pregled završnih objava.</b> QA (hunspell i AI pregled) je u objavi 2 označio ćiriličnu riječ „обери” koju je ubacio besplatni model, a u objavi 3 naziv „100% Kreatin - GymBeam” i alt tekst koji tvrdi da proizvod nije prikazan. Ispravci su zapisani kao pravila u <code>recipe/gymbeam.json → humanEdits</code> i primjenjuju se kroz iste servise kao u aplikaciji (svaka izmjena je nova verzija, vidi <code>faze/10b_ljudska_dorada.json</code>). Isto tako su dodani brand hashtagovi #GymBeam #GymBeamHR.`;

const timings = state.timings ?? {};
const waitS = Math.round(Object.entries(timings).filter(([k]) => !k.endsWith("_run1")).reduce((a, [, v]) => a + v, 0) / 1000);
const time = `${activeWork ? `<b>Aktivni rad: ${esc(activeWork)}</b> (dizajn recepta, aplikacija, provjera izvora, pregled i dorada rezultata). ` : ""}<b>Čekanje na generiranje</b> (zadnje puno pokretanje recepta, mjereno): ~${Math.round(waitS / 60)} min. Gotovo svo vrijeme otpada na besplatne AI pozive (~45 s po tekstualnom odgovoru, 30–90 s po slici). S besplatnim Gemini ili Groq ključem tekstualne faze traju nekoliko sekundi.`;

const textRun = runs.filter((r) => r.stage === "copywriting" && r.status === "succeeded").sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
const lastOk = (st) => runs.filter((r) => r.stage === st && r.status === "succeeded").sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
const byStage = [["brand_research", "brand research"], ["strategy", "strategija"], ["copywriting", "copywriting"], ["qa", "AI QA pregled"]]
  .map(([k, l]) => {
    const r = lastOk(k);
    if (!r) return null;
    const pm = db.prompts.filter((p) => p.campaignId === campaign.id && r.promptIds?.includes?.(p.id)).map((p) => p.model);
    return `${l}: <code>${esc(r.provider.replace(/^rules\+/, ""))} · ${esc(r.model || pm[0] || "")}</code>`;
  })
  .filter(Boolean)
  .join(", ");
const imgModels = [...new Set(images.map((i) => i.model))].join(", ");
let html = readFileSync(path.resolve("docs/upute-i-osvrt.html"), "utf8")
  .replace("{{TEXT_MODEL}}", `stvarno korišteno po fazi (iz zapisa izvođenja): ${byStage}. Bez ključa radi besplatni Pollinations (<code>text.pollinations.ai/openai</code>). S besplatnim <code>GEMINI_API_KEY</code> koristi se Gemini Flash, uz automatsku rezervu Flash-Lite pa Pollinations. Opcionalno je i Claude (<code>claude-opus-5-5</code>).`)
  .replace("{{IMAGE_MODEL}}", `${esc(inputs.providers.image.label)} → rezerva AI Horde (Stable Diffusion) → proceduralno. U predanim objavama: <code>${esc(imgModels)}</code>`)
  .replace("{{POSTS}}", posts)
  .replace("{{QA}}", qa)
  .replace("{{REFINEMENT}}", refinement)
  .replace("{{TIME}}", time);
const htmlPath = path.join(out, "Upute_i_osvrt.html");
writeFileSync(htmlPath, html);

const browsers = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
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
