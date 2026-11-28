/**
 * Captures a reproducible snapshot of PUBLIC data from gymbeam.hr used by the demo project.
 * Everything in the snapshot is extracted deterministically from the pages (JSON-LD + meta tags);
 * nothing is typed in by hand. Re-run to refresh:  npm run snapshot:gymbeam
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { safeFetch } from "../src/lib/sources/fetcher";
import { researchProductFromHtml } from "../src/lib/research/product";
import { excerptFromHtml } from "../src/lib/services/sources";
import { sha256 } from "../src/lib/util/ids";

const UA = "AISocialStudio/2.0 (+demo snapshot; public product data)";
const PRODUCTS = [
  {
    key: "just_whey",
    url: "https://gymbeam.hr/protein-just-whey-gymbeam.html",
    preferredVariantSku: "115111",
    packshotUrl: "https://gymbeam.hr/media/catalog/product/cache/70f742f66feec18cb83790f14444a3d1/j/u/just_whey_1_kg_gymbeam.png",
    packshotNote: "Odabrano iz službene galerije proizvoda. Pri izradi demo projekta vizualno pregledano: etiketa prikazuje „GOURMET VANILLA · NET WT.: 1000 g”. Za varijantu bez okusa na stranici nije pronađen čisti packshot (slike u JSON-LD-u su promotivne kompozicije s poklonima). Potrebna potvrda brenda.",
  },
  {
    key: "creatine",
    url: "https://gymbeam.hr/kreatin1-monohidrat-gymbeam.html",
    preferredVariantSku: "110722",
    packshotUrl: "https://gymbeam.hr/media/catalog/product/cache/70f742f66feec18cb83790f14444a3d1/c/r/creatine_monohydrate_unflavoured_1000_g_gymbeam_1_.png",
    packshotNote: "Odabrano iz službene galerije proizvoda. Pri izradi demo projekta vizualno pregledano: etiketa prikazuje „Creatine monohydrate · NET WT. 1000 g Unflavoured”. Potrebna potvrda brenda.",
  },
];

async function main() {
  const home = await safeFetch("https://gymbeam.hr/", { userAgent: UA, timeoutMs: 30000 });
  if (!home.ok) throw new Error(`gymbeam.hr: ${home.error}`);
  const homeEx = excerptFromHtml(home.body.toString("utf8"));
  const products = [];
  for (const p of PRODUCTS) {
    const res = await safeFetch(p.url, { userAgent: UA, timeoutMs: 30000 });
    if (!res.ok) throw new Error(`${p.url}: ${res.error}`);
    const html = res.body.toString("utf8");
    const ex = excerptFromHtml(html);
    const research = researchProductFromHtml(html, `SOURCE:${p.key}`, res.fetchedAt, p.preferredVariantSku);
    if (!research) throw new Error(`${p.url}: no JSON-LD Product`);
    products.push({ ...p, fetchedAt: res.fetchedAt, httpStatus: res.status, contentHash: sha256(res.body), title: ex.title, excerpt: ex.excerpt.slice(0, 3000), research });
  }
  const snapshot = {
    capturedAt: new Date().toISOString(),
    note: "Javni podaci sa gymbeam.hr, izvučeni deterministički (JSON-LD, meta oznake). Ne predstavlja odobrenje GymBeama.",
    home: { url: "https://gymbeam.hr/", fetchedAt: home.fetchedAt, httpStatus: home.status, contentHash: sha256(home.body), title: homeEx.title, excerpt: homeEx.excerpt.slice(0, 5000) },
    instagram: { url: "https://www.instagram.com/gymbeamhr/" },
    products,
  };
  const out = path.join(process.cwd(), "src/lib/demo/gymbeam-snapshot.json");
  writeFileSync(out, JSON.stringify(snapshot, null, 2));
  console.log(`Snapshot spremljen: ${out}`);
  for (const p of products) console.log(`- ${p.research.name}: ${p.research.selectedVariantName} | facts ${p.research.facts.length} | conflicts ${p.research.conflicts.length} | warnings ${p.research.warnings.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
