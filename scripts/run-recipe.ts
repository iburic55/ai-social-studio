/**
 * AI recept — od Instagram brenda do tri gotove objave, jednom naredbom.
 *
 *   npm run recipe -- recipe/gymbeam.json          # cijeli postupak (nastavlja od spremljene faze)
 *   npm run recipe -- recipe/gymbeam.json --fresh  # kreće ispočetka
 *
 * Faze (svaka sprema međurezultat u <out>/faze/):
 *   0 ulazi        → recipe JSON (brief, web, Instagram, proizvodi, packshotovi)
 *   1 brand AI     → istraživanje web-stranice + AI popunjavanje profila brenda
 *   1b instagram   → analiza objava iz javne link-in-bio stranice brenda + ljudska vizualna zapažanja
 *   2 proizvodi    → deterministička ekstrakcija sa službenih stranica + službeni packshot
 *   3–12 pipeline  → briefing, brand_research, product_research, strategy (+07b obrazloženje), copywriting,
 *                    image_generation, carousel, brand_consistency, qa, export
 *   13 isporuka    → raspakirane objave 1/2/3 (PNG + caption), PDF, JSON, promptovi, QA
 * Stanje se sprema u <out>/recipe-state.json; prekinuti rad nastavlja se od zadnje uspješne faze.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { createLocalContext } from "../src/lib/context";
import { runStage } from "../src/lib/ai/orchestrator";
import { resolveProviders } from "../src/lib/ai/providers";
import { STAGES } from "../src/lib/domain/schemas";
import { autofillBrand } from "../src/lib/services/brand-autofill";
import { createBrand, createCampaign, createProduct, saveCaption, updateBrand, updateSlide } from "../src/lib/services/domain";
import { researchProduct } from "../src/lib/services/product-research";
import { importOfficialImage } from "../src/lib/services/sources";
import { loadCampaignBundle } from "../src/lib/services/bundle";
import { providerStatus, serverEnv } from "../src/lib/util/env";
import { ensureBrandFit } from "../src/lib/services/brand-fit";
import { buildPostsMarkdown } from "../src/lib/export/posts-md";
import { analyzeInstagram } from "../src/lib/services/instagram-analysis";

// Load .env.local like Next.js does (optional keys; works without any).
for (const f of [".env.local", ".env"]) {
  try {
    if (existsSync(f)) process.loadEnvFile(f);
  } catch {
    /* ignore */
  }
}

type Recipe = {
  out: string;
  brand: { name?: string; website: string; instagramHandle: string; instagramNotes?: string; extraNotes?: string; paletteOverride?: Record<string, string> };
  products: { name: string; url: string; selectedVariantSku?: string; packshotUrl?: string; packshotNote?: string }[];
  campaign: { name: string; brief: Record<string, unknown> };
  /** documented human review step, applied after the carousel stage (before brand consistency + QA) */
  humanEdits?: { brandHashtags?: string[]; replace?: { find: string; with: string; why?: string }[] };
};
type State = { brandId?: string; productIds?: string[]; campaignId?: string; done: string[]; timings: Record<string, number> };

const args = process.argv.slice(2);
const recipePath = args.find((a) => !a.startsWith("--")) ?? "recipe/gymbeam.json";
const fresh = args.includes("--fresh");

const log = (msg: string) => console.log(`[${new Date().toLocaleTimeString("hr-HR")}] ${msg}`);
const write = (file: string, data: unknown) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data, null, 2));
};

async function main() {
  const recipe = JSON.parse(readFileSync(recipePath, "utf8")) as Recipe;
  const out = path.resolve(recipe.out);
  const phases = path.join(out, "faze");
  const stateFile = path.join(out, "recipe-state.json");
  if (fresh && existsSync(out)) rmSync(out, { recursive: true, force: true });
  mkdirSync(phases, { recursive: true });
  const state: State = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : { done: [], timings: {} };
  const save = () => write(stateFile, state);
  const env = serverEnv();
  const ctx = createLocalContext(env.dataDir);
  const providers = resolveProviders();
  const status = providerStatus();
  log(`Tekst: ${status.text.label} · ${status.text.model} | Slike: ${status.image.label} · ${status.image.model}`);
  write(path.join(phases, "00_ulazi.json"), { recipe, providers: status, startedAt: new Date().toISOString() });

  const phase = async (key: string, fn: () => Promise<void>) => {
    if (state.done.includes(key)) return log(`✓ ${key} (spremljeno, preskačem)`);
    log(`→ ${key}…`);
    const t = Date.now();
    await fn();
    state.timings[key] = Date.now() - t;
    state.done.push(key);
    save();
    log(`✓ ${key} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  };

  // 1 — AI istraživanje brenda + popunjavanje profila
  await phase("01_brand_ai", async () => {
    const r = await autofillBrand(ctx, recipe.brand);
    write(path.join(phases, "01_brand_analiza.json"), r);
    // human refinement (documented in the recipe JSON): optional palette override on top of the AI suggestion
    const { $comment: _c, ...override } = recipe.brand.paletteOverride ?? {};
    const palette = { ...r.suggestion.palette, ...override, confirmedBySource: Boolean(override.accent && override.accent.toLowerCase() === r.suggestion.palette.accent.toLowerCase()) || r.suggestion.palette.confirmedBySource };
    if (Object.keys(override).length) log(`   ✎ ljudska dorada palete: AI ${r.suggestion.palette.background}/${r.suggestion.palette.accent} → ${palette.background}/${palette.accent}`);
    const brand = await createBrand(ctx, { ...r.suggestion, palette, name: recipe.brand.name || r.suggestion.name });
    state.brandId = brand.id;
  });

  // 1b — Instagram analiza iz materijala koji brend sam objavljuje (link-in-bio, captioni) + ljudska vizualna zapažanja
  if (recipe.brand.instagramNotes?.trim()) {
    await phase("01b_instagram_analiza", async () => {
      const r = await analyzeInstagram({ brandName: recipe.brand.name || "Brend", handle: recipe.brand.instagramHandle, notes: recipe.brand.instagramNotes! });
      write(path.join(phases, "01b_instagram_analiza.json"), { source: (recipe.brand as { instagramSource?: string }).instagramSource ?? "", ...r });
    });
  }

  // 2 — proizvodi: službena stranica + službeni packshot
  await phase("02_proizvodi", async () => {
    const ids: string[] = [];
    const report: unknown[] = [];
    for (const p of recipe.products) {
      const prod = await createProduct(ctx, state.brandId!, { name: p.name, url: p.url, selectedVariantSku: p.selectedVariantSku ?? "" });
      const research = await researchProduct(ctx, prod, true);
      const fresh = (await ctx.repo.get("products", prod.id))!;
      const packshot = p.packshotUrl || fresh.officialImageUrls[0];
      let asset: string | null = null;
      if (packshot) asset = (await importOfficialImage(ctx, { brandId: state.brandId!, productId: prod.id, url: packshot, productUrl: p.url, notes: p.packshotNote })).id;
      ids.push(prod.id);
      report.push({ product: (await ctx.repo.get("products", prod.id))!, research, packshot, asset });
    }
    state.productIds = ids;
    write(path.join(phases, "02_proizvodi.json"), report);
  });

  await phase("03_kampanja", async () => {
    const c = await createCampaign(ctx, { brandId: state.brandId!, name: recipe.campaign.name, brief: recipe.campaign.brief, productIds: state.productIds });
    state.campaignId = c.id;
  });

  // 3–12 — pipeline faze (+ 10b ljudska dorada nakon karusela)
  let n = 4;
  for (const s of STAGES) {
    const key = `${String(n++).padStart(2, "0")}_${s}`;
    await phase(key, async () => {
      const run = await runStage(ctx, state.campaignId!, s, {}, providers);
      write(path.join(phases, `${key}.json`), run);
      if (run.status === "failed") throw new Error(`Faza ${s} nije uspjela: ${run.error}`);
      run.warnings.forEach((w) => log(`   ⚠ ${w}`));
    });
    if (s === "strategy") await phase("07b_obrazlozenje", async () => write(path.join(phases, "07b_obrazlozenje.json"), await ensureBrandFit(ctx, state.campaignId!)));
    if (s === "carousel") await phase("10b_ljudska_dorada", () => humanReview(recipe, state, ctx, phases));
  }

  // 13 — isporuka: raspakiraj ZIP u mape po objavama
  await phase("14_isporuka", async () => {
    const b = await loadCampaignBundle(ctx, state.campaignId!);
    const exp = b.exports.sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
    if (!exp) throw new Error("Export nije pronađen");
    const zipBuf = await ctx.storage.get(`${ctx.user.id}/campaigns/${b.campaign.id}/exports/${exp.id}.zip`);
    writeFileSync(path.join(out, exp.fileName), zipBuf);
    const zip = await JSZip.loadAsync(zipBuf);
    const dir = path.join(out, "paket");
    for (const [name, f] of Object.entries(zip.files)) {
      if (f.dir) continue;
      const target = path.join(dir, name);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, await f.async("nodebuffer"));
    }
    // Pregled objava 1/2/3 (cilj, format, obrazloženje, slajdovi redom, caption, izvori)
    const fresh = await loadCampaignBundle(ctx, state.campaignId!);
    write(path.join(out, "OBJAVE.md"), buildPostsMarkdown(fresh, { outDir: out, textLabel: `${status.text.label} (${status.text.model})`, imageLabel: status.image.label, instagramAnalysed: existsSync(path.join(phases, "01b_instagram_analiza.json")), instagram: existsSync(path.join(phases, "01b_instagram_analiza.json")) ? JSON.parse(readFileSync(path.join(phases, "01b_instagram_analiza.json"), "utf8")) : null }));
  });

  write(path.join(out, "vrijeme.json"), { ...state.timings, ukupnoSekundi: Math.round(Object.values(state.timings).reduce((a, b) => a + b, 0) / 1000) });
  log(`Gotovo → ${out}`);
}

/** Applies the documented human edits (recipe.humanEdits) through the same services the UI uses — every change is versioned. */
async function humanReview(recipe: Recipe, state: State, ctx: ReturnType<typeof createLocalContext>, phases: string) {
  const edits = recipe.humanEdits ?? {};
  const changes: unknown[] = [];
  if (edits.brandHashtags?.length) {
    await updateBrand(ctx, state.brandId!, { brandHashtags: edits.brandHashtags });
    changes.push({ target: "brand.brandHashtags", value: edits.brandHashtags });
  }
  const rules = edits.replace ?? [];
  const apply = (t: string) => rules.reduce((acc, r) => acc.split(r.find).join(r.with), t);
  const cyr = /[Ѐ-ӿ]/;
  const b = await loadCampaignBundle(ctx, state.campaignId!);
  for (const c of b.concepts) {
    const cap = b.latestCaptions.get(c.id);
    if (cap) {
      const text = apply(cap.text), altText = apply(cap.altText);
      if (text !== cap.text || altText !== cap.altText) {
        await saveCaption(ctx, c.id, { text, hashtags: cap.hashtags, altText });
        changes.push({ target: `caption: ${c.title}`, before: cap.text, after: text, altBefore: cap.altText, altAfter: altText });
      }
      if (cyr.test(text + altText)) log(`   ⚠ ćirilica u captionu „${c.title}” — dodaj pravilo u humanEdits.replace`);
    }
  }
  for (const sl of b.slides) {
    const f = { kicker: apply(sl.kicker), headline: apply(sl.headline), body: apply(sl.body), ctaText: apply(sl.ctaText) };
    if (f.kicker !== sl.kicker || f.headline !== sl.headline || f.body !== sl.body || f.ctaText !== sl.ctaText) {
      await updateSlide(ctx, sl.id, f);
      changes.push({ target: `slide ${sl.format} #${sl.order + 1}`, before: { kicker: sl.kicker, headline: sl.headline }, after: { kicker: f.kicker, headline: f.headline } });
    }
  }
  write(path.join(phases, "10b_ljudska_dorada.json"), { rules, brandHashtags: edits.brandHashtags ?? [], changes });
  log(`   ✎ ljudska dorada: ${changes.length} izmjena`);
}

main().catch((e) => {
  console.error("\n✗ Recept prekinut:", e?.message ?? e);
  console.error("  Ponovno pokreni istu naredbu — nastavlja od zadnje uspješne faze.");
  process.exit(1);
});
