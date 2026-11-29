import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import type { loadCampaignBundle } from "@/lib/services/bundle";

type Bundle = Awaited<ReturnType<typeof loadCampaignBundle>>;

const FORMAT: Record<string, string> = { carousel: "karusel", single: "jedna slika", story: "story" };
const FUNNEL: Record<string, string> = { awareness: "svijest", consideration: "razmatranje", conversion: "konverzija", retention: "zadržavanje", engagement: "angažman" };
const FETCH: Record<string, string> = { fetched: "dohvaćeno", unavailable: "NEDOSTUPNO", blocked: "BLOKIRANO", not_fetched: "nije dohvaćeno", manual: "ručni unos" };
const VERIFY: Record<string, string> = { verified: "provjereno", needs_review: "treba provjeru", hypothesis: "pretpostavka" };

/** PNG files of one post in the unpacked export, in slide order (relative to outDir). */
function slideFiles(outDir: string, order: number) {
  const pkg = path.join(outDir, "paket");
  if (!existsSync(pkg)) return { feed: [] as string[], story: [] as string[] };
  const root = path.join(pkg, readdirSync(pkg)[0] ?? "");
  const slides = path.join(root, "slides");
  if (!existsSync(slides)) return { feed: [], story: [] };
  const dir = readdirSync(slides).find((d) => d.startsWith(String(order + 1).padStart(2, "0")));
  const list = (fmt: string) => {
    const d = dir ? path.join(slides, dir, fmt) : "";
    return d && existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".png")).sort().map((f) => path.relative(outDir, path.join(d, f)).replace(/\\/g, "/")) : [];
  };
  return { feed: list("feed"), story: list("story") };
}

/**
 * OBJAVE.md — the human-readable deliverable: posts 1/2/3 with goal, format, rationale and brand fit,
 * the slides in order, caption, hashtags, alt text, the sources each claim rests on, and all inputs.
 */
type IgPhase = { source?: string; provider?: string; model?: string; analysis: import("@/lib/services/instagram-analysis").InstagramAnalysis } | null;
const KIND: Record<string, string> = { verified: "provjereno", observation: "zapažanje", assumption: "pretpostavka" };

function instagramSection(ig: IgPhase): string[] {
  if (!ig) return [];
  const a = ig.analysis;
  return [
    "## Analiza Instagram profila",
    "",
    `Izvor: ${ig.source || "—"} (javna link-in-bio stranica brenda: 24 nedavne objave s captionom i poveznicom) + ljudska vizualna zapažanja sa snimke \`faze/01b_instagram_linkinbio.jpg\`. Model: ${ig.provider ?? ""} ${ig.model ?? ""}. Instagram.com se ne dohvaća automatski.`,
    "",
    a.summary,
    "",
    `| | |`,
    `|---|---|`,
    `| Ton | ${a.tone} |`,
    `| Publika | ${a.audience} |`,
    `| Teme | ${a.themes.join(" · ")} |`,
    `| Vizualni stil | ${a.visualStyle} |`,
    `| Boje | ${a.colors.join(" · ")} |`,
    `| Prikaz proizvoda | ${a.productDisplay} |`,
    `| Prikaz osoba | ${a.peopleDisplay} |`,
    `| Formati | ${a.formats} |`,
    `| Captioni | ${a.captionPatterns} |`,
    `| Hashtagovi | ${a.hashtags.join(" ")} |`,
    "",
    "**Primjeri:**",
    "",
    ...a.examples.map((e) => `- Objava ${e.post}: ${e.observation} → ${e.link}`),
    "",
    "**Činjenice i zaključci:**",
    "",
    ...a.facts.map((f) => `- *${KIND[f.kind] ?? f.kind}* — ${f.text} (${f.source})`),
    "",
    `**Naše objave u odnosu na profil:** ${a.fitWithPlannedPosts}`,
    "",
    ...(a.unavailable.length ? ["**Nedostupno:** " + a.unavailable.join(" · "), ""] : []),
  ];
}

export function buildPostsMarkdown(b: Bundle, opts: { outDir: string; textLabel: string; imageLabel: string; instagramAnalysed: boolean; instagram?: IgPhase }) {
  const ig = b.brand.instagramHandle ? `https://www.instagram.com/${b.brand.instagramHandle.replace(/^@/, "")}/` : "";
  const md = [
    `# ${b.campaign.name}`,
    "",
    `**Brend:** ${b.brand.name} · **Instagram:** ${b.brand.instagramHandle}${ig ? ` (${ig})` : ""} · **Web:** ${b.brand.website}`,
    `**Modeli:** tekst ${opts.textLabel} · slike ${opts.imageLabel}`,
    "",
  ];
  md.push(...instagramSection(opts.instagram ?? null));
  const srcById = new Map(b.sources.map((s) => [s.id, s]));
  const concepts = [...b.concepts].sort((x, y) => x.order - y.order);
  concepts.forEach((c, i) => {
    const cap = b.latestCaptions.get(c.id);
    const files = slideFiles(opts.outDir, c.order);
    md.push(
      `## Objava ${i + 1}: ${c.title}`,
      "",
      `| Format | Cilj | Funnel | KPI |`,
      `|---|---|---|---|`,
      `| ${FORMAT[c.format] ?? c.format} (${files.feed.length} feed + ${files.story.length} story) | ${c.marketingObjective} | ${FUNNEL[c.funnelStage] ?? c.funnelStage} | ${c.kpi} |`,
      "",
      `**Koncept:** ${c.creativeConcept}`,
      "",
      `**Zašto odgovara brendu:** ${c.brandFit || "—"}`,
      "",
      `**Hook:** ${c.hook} · **Ključna poruka:** ${c.keyMessage} · **CTA:** ${c.cta}`,
      "",
      "### Slajdovi (redom)",
      "",
      ...files.feed.map((f, n) => `${n + 1}. [${path.basename(f)}](${f})`),
      ...(files.story.length ? ["", "Story:", ...files.story.map((f, n) => `${n + 1}. [${path.basename(f)}](${f})`)] : []),
      "",
      "### Caption",
      "",
      cap?.text ?? "",
      "",
      (cap?.hashtags ?? []).join(" "),
      "",
      `**Alt tekst:** ${cap?.altText ?? ""}`,
      "",
      "### Tvrdnje i izvori",
      "",
      ...(c.claims.length ? c.claims.map((cl) => `- ${cl.text} — ${cl.sourceIds.map((id) => srcById.get(id)?.url ?? id).join(", ") || "bez izvora"}`) : ["- Nema činjeničnih tvrdnji."]),
      "",
    );
  });
  md.push(
    "## Izvori i ulazne reference",
    "",
    `- Instagram profil: ${ig || b.brand.instagramHandle}${opts.instagramAnalysed ? ` — analiziran iz javne link-in-bio stranice brenda${opts.instagram?.source ? ` (${opts.instagram.source})` : ""}, vidi \`faze/01b_instagram_analiza.json\`; instagram.com se ne dohvaća automatski` : " — **feed nije automatski dohvaćen** (Instagram traži prijavu ili Meta Graph API)"}`,
    ...b.sources.map((s) => `- [${s.title || s.url}](${s.url}) · ${s.kind} · ${FETCH[s.fetchStatus] ?? s.fetchStatus} · ${VERIFY[s.verification] ?? s.verification}${s.error ? ` · ${s.error}` : ""}`),
    ...b.allProducts.flatMap((p) => [`- Proizvod: [${p.name}](${p.url})${p.selectedVariantSku ? ` · SKU ${p.selectedVariantSku}` : ""}`]),
    ...b.assets.filter((a) => a.kind === "packshot" && a.official).map((a) => `- Službeni packshot: ${a.sourceUrl || a.fileName}`),
    "- Ulazi recepta: `recipe/gymbeam.json` → `faze/00_ulazi.json`",
    "",
  );
  return md.join("\n");
}
