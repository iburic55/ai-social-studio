import "server-only";
import { z } from "zod";
import type { AppContext } from "@/lib/context";
import { resolveTextProvider } from "@/lib/ai/providers";
import { withRetry } from "@/lib/ai/retry";
import { BrandIntelligence, type Statement } from "@/lib/domain/schemas";
import { extractMeta } from "@/lib/sources/extract";
import { safeFetch, validateUrl } from "@/lib/sources/fetcher";
import { serverEnv } from "@/lib/util/env";
import { AppError } from "@/lib/util/errors";
import { nowIso } from "@/lib/util/ids";

export const AUTOFILL_TEMPLATE = { id: "brand-autofill", version: "1.0.0" } as const;

export const AutofillInput = z.object({
  name: z.string().trim().max(120).optional().default(""),
  website: z.string().trim().max(500).optional().default(""),
  instagramHandle: z.string().trim().max(80).optional().default(""),
  /** pasted Instagram bio + captions of recent posts (manual, because IG requires login) */
  instagramNotes: z.string().max(12000).optional().default(""),
  extraNotes: z.string().max(4000).optional().default(""),
});
export type AutofillInput = z.infer<typeof AutofillInput>;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "hex boja #RRGGBB");
const Fact = z.object({
  text: z.string().min(3),
  kind: z.enum(["verified_fact", "observation", "assumption", "recommendation"]),
  source: z.string().default(""),
});

/** AI output contract for the brand autofill. */
export const AutofillOutput = z.object({
  name: z.string().min(1),
  description: z.string().min(10),
  market: z.string().default("Hrvatska"),
  language: z.string().default("hr"),
  targetAudience: z.string().min(5),
  productsText: z.string().default(""),
  campaignGoal: z.string().default(""),
  toneOfVoice: z.string().min(5),
  competitors: z.array(z.string()).max(8).default([]),
  brandHashtags: z.array(z.string()).max(10).default([]),
  avoidWords: z.array(z.string()).max(15).default([]),
  palette: z.object({ background: hex, surface: hex, accent: hex, text: hex, muted: hex }),
  paletteReasoning: z.string().default(""),
  contentPillars: z.array(z.string()).max(8).default([]),
  instagram: z
    .object({ summary: z.string().default(""), tone: z.string().default(""), themes: z.array(z.string()).default([]), visualStyle: z.string().default("") })
    .default({ summary: "", tone: "", themes: [], visualStyle: "" }),
  recommendations: z.array(z.string()).max(8).default([]),
  facts: z.array(Fact).max(20).default([]),
  limitations: z.array(z.string()).max(8).default([]),
});
export type AutofillOutput = z.infer<typeof AutofillOutput>;

export type CrawledPage = { url: string; ok: boolean; status: number | null; title: string; error?: string; fetchedAt: string };

const ABOUT_HINT = /(o-nama|onama|about|o-brendu|nasa-prica|our-story|story|tko-smo|brand|o-nas|company)/i;

function topHexColors(html: string, limit = 8) {
  const counts = new Map<string, number>();
  for (const m of html.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
    let h = m[1].toLowerCase();
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    if (["ffffff", "000000"].includes(h)) continue;
    counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([h, n]) => `#${h} (${n}×)`);
}

function aboutLinks(html: string, base: URL) {
  const out: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1];
    const label = m[2].replace(/<[^>]+>/g, " ");
    if (!ABOUT_HINT.test(href) && !/o nama|about|naša priča|tko smo/i.test(label)) continue;
    try {
      const u = new URL(href, base);
      if (u.hostname !== base.hostname) continue;
      u.hash = "";
      if (!out.includes(u.toString()) && u.toString() !== base.toString()) out.push(u.toString());
    } catch {
      /* ignore bad href */
    }
    if (out.length >= 2) break;
  }
  return out;
}

async function crawlWebsite(website: string) {
  const env = serverEnv();
  const pages: CrawledPage[] = [];
  const excerpts: string[] = [];
  let themeColor = "";
  let colors: string[] = [];
  let siteName = "";
  let instagram = "";
  const siteWarnings: string[] = [];
  const opts = { userAgent: env.fetchUserAgent, timeoutMs: env.fetchTimeoutMs, allowPrivate: env.allowPrivateFetch, accept: "text/html,application/xhtml+xml" };

  const fetchPage = async (url: string) => {
    const r = await safeFetch(url, opts);
    if (!r.ok) {
      pages.push({ url, ok: false, status: r.status, title: "", error: r.error, fetchedAt: r.fetchedAt });
      return null;
    }
    const html = r.body.toString("utf8");
    const m = extractMeta(html);
    pages.push({ url: r.finalUrl, ok: true, status: r.status, title: m.ogTitle || m.title, fetchedAt: r.fetchedAt });
    excerpts.push(
      [
        `URL: ${r.finalUrl} (dohvaćeno ${r.fetchedAt})`,
        `TITLE: ${m.title}`,
        m.description && `META DESCRIPTION: ${m.description}`,
        m.ogDescription && m.ogDescription !== m.description && `OG DESCRIPTION: ${m.ogDescription}`,
        m.siteName && `SITE NAME: ${m.siteName}`,
        m.lang && `HTML LANG: ${m.lang}`,
        m.themeColor && `META THEME-COLOR: ${m.themeColor}`,
        m.headings.length && `HEADINGS: ${m.headings.slice(0, 25).join(" | ")}`,
        `TEXT: ${m.text.slice(0, 3500)}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
    themeColor ||= m.themeColor;
    siteName ||= m.siteName;
    // the brand's own Instagram link (header/footer) — used when the user did not type a handle
    instagram ||= html.match(/instagram\.com\/([A-Za-z0-9._]{2,30})(?=[/?"'#])/i)?.[1]?.replace(/^(p|reel|explore|accounts)$/i, "") ?? "";
    const local = [...new Set([...html.matchAll(/(?:href|content|src)=["'](https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^"']*)/gi)].map((x) => x[1]))];
    if (local.length) siteWarnings.push(`${r.finalUrl}: ${local.length} poveznica/oznaka pokazuje na lokalni razvojni server (npr. ${local[0]}). Posjetiteljima i društvenim mrežama to ne radi — vjerojatno og:url/og:image ili poveznice iz razvojne verzije stranice.`);
    if (!colors.length) colors = topHexColors(html);
    return { html, finalUrl: r.finalUrl };
  };

  const home = await fetchPage(website);
  if (home) {
    for (const link of aboutLinks(home.html, new URL(home.finalUrl))) await fetchPage(link);
  }
  return { pages, excerpts, themeColor, colors, siteName, instagram, siteWarnings: [...new Set(siteWarnings)] };
}

function autofillPrompt(input: AutofillInput, crawl: Awaited<ReturnType<typeof crawlWebsite>> | null) {
  const system = [
    "Ti si senior brand strateg i social media analitičar za hrvatsko tržište.",
    "Zadatak: iz dostupnih izvora (web-stranica brenda, ručno zalijepljeni Instagram bio i opisi objava, bilješke korisnika) popuni profil brenda za produkciju Instagram sadržaja.",
    "PRAVILA:",
    "- Svaku činjenicu u 'facts' označi: verified_fact (doslovno piše u izvoru, navedi URL ili 'instagram-notes'), observation (tvoj zaključak iz izvora), assumption (nije u izvorima — opće znanje ili pretpostavka), recommendation.",
    "- Ne izmišljaj cijene, nutritivne vrijednosti, nagrade, certifikate ni izjave osoba.",
    "- Paleta: ako izvor ima theme-color ili ponavljane boje, temelji paletu na njima i to objasni u 'paletteReasoning'. Background i text moraju imati dobar kontrast (WCAG AA).",
    "- brandHashtags počinju s #. avoidWords su izrazi koje brend ne bi smio koristiti (npr. pretjerana zdravstvena obećanja: 'garantirano', 'čudo', 'liječi').",
    "- Piši na hrvatskom, konkretno i sažeto (targetAudience, toneOfVoice, campaignGoal po 1–3 rečenice).",
    "- U 'limitations' navedi što nije bilo dostupno (npr. Instagram feed nije automatski dohvaćen).",
  ].join("\n");
  const user = [
    `BREND (unos korisnika): ${input.name || "(nije naveden — zaključi iz izvora)"}`,
    `INSTAGRAM PROFIL: ${input.instagramHandle || "(nije naveden)"}`,
    `WEB-STRANICA: ${input.website || "(nije navedena)"}`,
    "",
    "=== IZVORI S WEB-STRANICE ===",
    crawl?.excerpts.length ? crawl.excerpts.join("\n\n---\n\n") : "(web-stranica nije dohvaćena)",
    crawl?.colors.length ? `\nNAJČEŠĆE HEX BOJE U HTML/CSS-u: ${crawl.colors.join(", ")}` : "",
    crawl?.pages.filter((p) => !p.ok).length ? `\nNEDOSTUPNI IZVORI: ${crawl.pages.filter((p) => !p.ok).map((p) => `${p.url} (${p.error})`).join("; ")}` : "",
    "",
    "=== INSTAGRAM (ručno zalijepljen bio i opisi objava; automatski dohvat nije moguć bez prijave/Meta API-ja) ===",
    input.instagramNotes || "(nije zalijepljeno — Instagram analizu označi kao ograničenje)",
    "",
    "=== DODATNE BILJEŠKE KORISNIKA ===",
    input.extraNotes || "(nema)",
  ].join("\n");
  return { system, user };
}

function mockAutofill(input: AutofillInput, crawl: Awaited<ReturnType<typeof crawlWebsite>> | null): AutofillOutput {
  const meta = crawl?.excerpts[0] ?? "";
  const desc = meta.match(/META DESCRIPTION: (.*)/)?.[1] ?? "";
  const accent = /^#[0-9a-f]{6}$/i.test(crawl?.themeColor ?? "") ? crawl!.themeColor : "#C6F432";
  const name = input.name || crawl?.siteName || (input.instagramHandle || "Brend").replace(/^@/, "");
  return {
    name,
    description: desc || `${name} — opis nije dostupan iz izvora (MOCK, bez AI-ja).`,
    market: "Hrvatska",
    language: "hr",
    targetAudience: "MOCK: definiraj publiku ručno ili uključi AI provider.",
    productsText: "",
    campaignGoal: "",
    toneOfVoice: "MOCK: ton nije analiziran bez AI-ja.",
    competitors: [],
    brandHashtags: [`#${name.replace(/[^\p{L}\p{N}]/gu, "")}`],
    avoidWords: ["garantirano", "čudo", "liječi"],
    palette: { background: "#0B0D0C", surface: "#16191A", accent, text: "#FFFFFF", muted: "#A3A9A6" },
    paletteReasoning: crawl?.themeColor ? `Accent iz meta theme-color (${crawl.themeColor}).` : "Zadana paleta.",
    contentPillars: [],
    instagram: { summary: "", tone: "", themes: [], visualStyle: "" },
    recommendations: [],
    facts: desc ? [{ text: desc, kind: "verified_fact", source: crawl?.pages[0]?.url ?? "" }] : [],
    limitations: ["MOCK način: AI provider nije dostupan, polja su popunjena samo iz meta podataka."],
  };
}

function toIntelligence(out: AutofillOutput, mode: "live" | "mock"): BrandIntelligence {
  const st = (text: string, kind: Statement["kind"], confidence: Statement["confidence"] = "medium"): Statement => ({ text, kind, sourceIds: [], confidence });
  const factsOf = (k: Statement["kind"]) => out.facts.filter((f) => f.kind === k).map((f) => st(f.source ? `${f.text} (izvor: ${f.source})` : f.text, k, k === "verified_fact" ? "high" : "medium"));
  return BrandIntelligence.parse({
    positioning: [st(out.description, "observation"), ...factsOf("verified_fact")],
    toneOfVoice: [st(out.toneOfVoice, "observation"), ...(out.instagram.tone ? [st(`Instagram: ${out.instagram.tone}`, "observation")] : [])],
    targetAudience: [st(out.targetAudience, "assumption")],
    visualIdentity: out.instagram.visualStyle ? [st(out.instagram.visualStyle, "observation")] : [],
    colorsAndTypography: out.paletteReasoning ? [st(out.paletteReasoning, "observation")] : [],
    contentCategories: [...out.contentPillars.map((p) => st(p, "recommendation")), ...out.instagram.themes.map((t) => st(`Instagram tema: ${t}`, "observation"))],
    competitiveContext: out.competitors.map((c) => st(c, "assumption", "low")),
    recommendations: [...out.recommendations.map((r) => st(r, "recommendation")), ...factsOf("recommendation")],
    limitations: out.limitations,
    generatedAt: nowIso(),
    mode,
  });
}

export async function autofillBrand(_ctx: AppContext, raw: unknown) {
  const input = AutofillInput.parse(raw);
  if (!input.website && !input.instagramHandle && !input.instagramNotes && !input.name) {
    throw new AppError("Upiši barem web-stranicu, Instagram profil ili naziv brenda.", 422);
  }
  let website = input.website;
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website && !validateUrl(website)) throw new AppError("Web-stranica mora biti valjan http(s) URL", 422);
  const typed = input.instagramHandle ? `@${input.instagramHandle.replace(/^@|https?:\/\/(www\.)?instagram\.com\//gi, "").replace(/\/.*$/, "")}` : "";

  const crawl = website ? await crawlWebsite(website) : null;
  const instagramHandle = typed || (crawl?.instagram ? `@${crawl.instagram}` : "");
  const provider = resolveTextProvider();
  const prompt = autofillPrompt({ ...input, website, instagramHandle }, crawl);
  const started = Date.now();
  const { value: result, attempts } = await withRetry(
    () =>
      provider.generate({
        templateId: AUTOFILL_TEMPLATE.id,
        templateVersion: AUTOFILL_TEMPLATE.version,
        system: prompt.system,
        user: prompt.user,
        schema: AutofillOutput,
        mock: () => mockAutofill({ ...input, website, instagramHandle }, crawl),
        maxTokens: 6000,
      }),
    { retries: 2 },
  );
  const out = result.data;
  const mode = provider.mode;
  return {
    suggestion: {
      name: input.name || out.name,
      instagramHandle,
      website,
      market: out.market || "Hrvatska",
      targetAudience: out.targetAudience,
      productsText: out.productsText,
      campaignGoal: out.campaignGoal,
      toneOfVoice: out.toneOfVoice,
      competitors: out.competitors,
      visualReferences: [],
      avoidWords: out.avoidWords,
      brandHashtags: out.brandHashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).map((h) => h.replace(/\s+/g, "")),
      palette: { ...out.palette, confirmedBySource: Boolean(crawl?.themeColor && out.palette.accent.toLowerCase() === crawl.themeColor.toLowerCase()) },
      intelligence: toIntelligence(out, mode),
    },
    analysis: out,
    sources: crawl?.pages ?? [],
    /** problems found on the brand's own site (shown to the user; not used as facts) */
    siteWarnings: crawl?.siteWarnings ?? [],
    run: { provider: provider.name, model: result.model, mode, attempts, ms: Date.now() - started, template: `${AUTOFILL_TEMPLATE.id}@${AUTOFILL_TEMPLATE.version}`, prompt },
  };
}
