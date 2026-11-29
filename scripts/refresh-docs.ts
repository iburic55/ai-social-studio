/**
 * Rebuild the human-readable deliverables from the saved campaign without regenerating posts:
 * fills missing "zašto odgovara brendu" (07b) and rewrites OBJAVE.md (slides in order, sources).
 *   npm run docs -- recipe/gymbeam.json
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createLocalContext } from "../src/lib/context";
import { loadCampaignBundle } from "../src/lib/services/bundle";
import { ensureBrandFit } from "../src/lib/services/brand-fit";
import { buildPostsMarkdown } from "../src/lib/export/posts-md";
import { providerStatus, serverEnv } from "../src/lib/util/env";
import { analyzeInstagram } from "../src/lib/services/instagram-analysis";

for (const f of [".env.local", ".env"]) {
  try {
    if (existsSync(f)) process.loadEnvFile(f);
  } catch {
    /* ignore */
  }
}

async function main() {
  const recipePath = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "recipe/gymbeam.json";
  const recipe = JSON.parse(readFileSync(recipePath, "utf8"));
  const out = path.resolve(recipe.out);
  const state = JSON.parse(readFileSync(path.join(out, "recipe-state.json"), "utf8"));
  const ctx = createLocalContext(serverEnv().dataDir);
  // 1b — Instagram analysis (runs when the recipe has Instagram material and the phase output is missing or --ig is passed)
  const igFile = path.join(out, "faze", "01b_instagram_analiza.json");
  if (recipe.brand.instagramNotes?.trim() && (!existsSync(igFile) || process.argv.includes("--ig"))) {
    const b0 = await loadCampaignBundle(ctx, state.campaignId);
    const planned = [...b0.concepts].sort((x, y) => x.order - y.order).map((c) => `${c.order + 1}. ${c.title} (${c.format}): ${c.creativeConcept}`).join("\n");
    const r = await analyzeInstagram({ brandName: recipe.brand.name || b0.brand.name, handle: recipe.brand.instagramHandle, notes: recipe.brand.instagramNotes, plannedPosts: planned });
    writeFileSync(igFile, JSON.stringify({ source: recipe.brand.instagramSource ?? "", ...r }, null, 2));
    console.log(`• Instagram analiza (${r.provider} · ${r.model}, ${Math.round(r.ms / 1000)} s): ${r.analysis.summary}`);
    if (!state.done.includes("01b_instagram_analiza")) {
      state.done.splice(1, 0, "01b_instagram_analiza");
      writeFileSync(path.join(out, "recipe-state.json"), JSON.stringify(state, null, 2));
    }
  }
  const fit = await ensureBrandFit(ctx, state.campaignId);
  writeFileSync(path.join(out, "faze", "07b_obrazlozenje.json"), JSON.stringify(fit, null, 2));
  fit.forEach((f) => console.log(`• ${f.title}: ${f.brandFit} ${f.generated ? `(${f.provider})` : ""}`));
  const b = await loadCampaignBundle(ctx, state.campaignId);
  const st = providerStatus();
  const ulazi = JSON.parse(readFileSync(path.join(out, "faze", "00_ulazi.json"), "utf8"));
  writeFileSync(path.join(out, "OBJAVE.md"), buildPostsMarkdown(b, { outDir: out, textLabel: ulazi.providers?.text?.label ?? st.text.label, imageLabel: ulazi.providers?.image?.label ?? st.image.label, instagramAnalysed: existsSync(igFile), instagram: existsSync(igFile) ? JSON.parse(readFileSync(igFile, "utf8")) : null }));
  console.log(`OBJAVE.md → ${path.join(out, "OBJAVE.md")}`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
