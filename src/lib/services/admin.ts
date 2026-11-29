import "server-only";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import type { AppContext } from "@/lib/context";
import { readUsage, usageFileSize, type UsageEvent } from "@/lib/usage";
import { providerStatus, serverEnv } from "@/lib/util/env";

export type ProviderCard = {
  id: string;
  name: string;
  kind: "text" | "image";
  role: "active" | "fallback" | "available" | "not_configured";
  free: boolean;
  needsKey: boolean;
  keySet: boolean;
  limits: string[];
  /** daily cap if documented (used for "remaining" estimate) */
  dailyCap: number | null;
  /** minimum gap between calls (free pacing) */
  cooldownMs: number;
  signup?: string;
};

function catalogue(): ProviderCard[] {
  const env = serverEnv();
  const st = providerStatus();
  const role = (kind: "text" | "image", id: string, configured: boolean): ProviderCard["role"] =>
    (kind === "text" ? st.text.provider : st.image.provider) === id ? "active" : configured ? "available" : "not_configured";
  return [
    {
      id: "pollinations", name: "Pollinations · tekst", kind: "text", role: role("text", "pollinations", true), free: true, needsKey: false, keySet: Boolean(env.pollinationsKey),
      limits: env.pollinationsKey ? ["S ključem: viši limiti prema računu"] : ["Bez ključa: 1 AI odgovor svakih 45 s po IP adresi", "Najviše ~16 000 znakova po zahtjevu (aplikacija sama skraćuje)", "Bez dnevnog limita za anonimni tier"],
      dailyCap: null, cooldownMs: env.pollinationsKey ? 0 : 46_000, signup: "https://enter.pollinations.ai",
    },
    {
      id: "gemini", name: "Google Gemini", kind: "text", role: role("text", "gemini", Boolean(env.geminiKey)), free: true, needsKey: true, keySet: Boolean(env.geminiKey),
      limits: ["Besplatan ključ bez kartice", "Limiti po modelu (zahtjeva/min i /dan) — vidi Google AI Studio"], dailyCap: null, cooldownMs: 0, signup: "https://aistudio.google.com/apikey",
    },
    {
      id: "groq", name: "Groq", kind: "text", role: role("text", "groq", Boolean(env.groqKey)), free: true, needsKey: true, keySet: Boolean(env.groqKey),
      limits: ["Besplatan ključ bez kartice", "~30 zahtjeva/min i ~1 000 zahtjeva/dan po modelu", "Točan ostatak čita se iz x-ratelimit zaglavlja"], dailyCap: 1000, cooldownMs: 2_000, signup: "https://console.groq.com/keys",
    },
    {
      id: "anthropic", name: "Anthropic Claude", kind: "text", role: role("text", "anthropic", Boolean(env.anthropicKey)), free: false, needsKey: true, keySet: Boolean(env.anthropicKey),
      limits: ["Plaća se po tokenu", `Model: ${env.anthropicModel}`], dailyCap: null, cooldownMs: 0, signup: "https://console.anthropic.com",
    },
    {
      id: "pollinations-image", name: "Pollinations Flux · slike", kind: "image", role: st.image.provider === "pollinations" ? "active" : "available", free: true, needsKey: false, keySet: Boolean(env.pollinationsKey),
      limits: ["Bez ključa: ~1 slika / 16 s, vodeni žig se automatski reže", "Besplatni Classic API zna biti preopterećen (503) → automatski prelazak na AI Horde"], dailyCap: null, cooldownMs: env.pollinationsKey ? 0 : 16_000, signup: "https://enter.pollinations.ai",
    },
    {
      id: "aihorde", name: "AI Horde · slike (rezerva)", kind: "image", role: st.image.provider === "pollinations" ? "fallback" : "available", free: true, needsKey: false, keySet: false,
      limits: ["Volonterska mreža, anonimno bez registracije", "Anonimno do 576×576 px (aplikacija skalira na 1080 px)", "Red čekanja ovisi o opterećenju (vidi ETA)"], dailyCap: null, cooldownMs: 0, signup: "https://aihorde.net/register",
    },
    {
      id: "openai", name: "OpenAI Images", kind: "image", role: st.image.provider === "openai" ? "active" : env.openaiKey ? "available" : "not_configured", free: false, needsKey: true, keySet: Boolean(env.openaiKey),
      limits: ["Plaća se po slici", `Model: ${env.openaiImageModel}`], dailyCap: null, cooldownMs: 0, signup: "https://platform.openai.com/api-keys",
    },
  ];
}

const usageKey = (e: UsageEvent) => (e.kind === "image" && e.provider === "pollinations" ? "pollinations-image" : e.provider === "mock" && e.kind === "image" ? "mock-image" : e.provider);

async function dirSize(dir: string): Promise<number> {
  let total = 0;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += await dirSize(p);
    else total += await stat(p).then((s) => s.size).catch(() => 0);
  }
  return total;
}

export async function adminSnapshot(ctx: AppContext) {
  const env = serverEnv();
  const events = await readUsage(7 * 24 * 3600_000);
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const today = events.filter((e) => Date.parse(e.t) >= startOfDay.getTime());
  const cards = catalogue().map((c) => {
    const mine = events.filter((e) => usageKey(e) === c.id);
    const t = mine.filter((e) => Date.parse(e.t) >= startOfDay.getTime());
    const ok = t.filter((e) => e.ok);
    const last = mine[mine.length - 1];
    const lastLimits = [...mine].reverse().find((e) => e.limits)?.limits ?? null;
    const remainingHeader = lastLimits?.["x-ratelimit-remaining-requests"] ?? lastLimits?.["x-ratelimit-remaining-requests-day"] ?? null;
    return {
      ...c,
      today: { calls: t.length, ok: ok.length, failed: t.length - ok.length, rateLimited: t.filter((e) => e.rateLimited).length, avgMs: ok.length ? Math.round(ok.reduce((a, e) => a + e.ms, 0) / ok.length) : 0, tokensIn: t.reduce((a, e) => a + (e.tokensIn ?? 0), 0), tokensOut: t.reduce((a, e) => a + (e.tokensOut ?? 0), 0) },
      week: { calls: mine.length, ok: mine.filter((e) => e.ok).length },
      lastAt: last?.t ?? null,
      lastOk: last?.ok ?? null,
      lastError: [...mine].reverse().find((e) => !e.ok)?.error ?? null,
      nextFreeAt: c.cooldownMs && last ? new Date(Date.parse(last.t) + c.cooldownMs).toISOString() : null,
      remaining: remainingHeader != null ? Number(remainingHeader) : c.dailyCap != null ? Math.max(0, c.dailyCap - t.length) : null,
      remainingSource: remainingHeader != null ? "zaglavlje providera" : c.dailyCap != null ? "procjena (dnevni limit − današnji pozivi)" : null,
      limitHeaders: lastLimits,
    };
  });

  // hourly buckets for the last 24 h
  const now = Date.now();
  const hours = Array.from({ length: 24 }, (_, i) => {
    const from = now - (24 - i) * 3600_000;
    const to = from + 3600_000;
    const ev = events.filter((e) => {
      const ts = Date.parse(e.t);
      return ts >= from && ts < to;
    });
    return { from: new Date(from).toISOString(), text: ev.filter((e) => e.kind === "text").length, image: ev.filter((e) => e.kind === "image").length, failed: ev.filter((e) => !e.ok).length };
  });

  const okToday = today.filter((e) => e.ok);
  const [brands, campaigns, images, exports, runs] = await Promise.all([
    ctx.repo.list("brands", { ownerId: ctx.user.id }),
    ctx.repo.list("campaigns", { ownerId: ctx.user.id }),
    ctx.repo.list("generated_images"),
    ctx.repo.list("exports"),
    ctx.repo.list("stage_runs"),
  ]);
  const imgToday = images.filter((i) => Date.parse(i.createdAt) >= startOfDay.getTime());
  const st = providerStatus();
  return {
    generatedAt: new Date().toISOString(),
    status: st,
    kpi: {
      callsToday: today.length,
      successRate: today.length ? Math.round((okToday.length / today.length) * 100) : null,
      avgMs: okToday.length ? Math.round(okToday.reduce((a, e) => a + e.ms, 0) / okToday.length) : 0,
      rateLimitedToday: today.filter((e) => e.rateLimited).length,
      fallbackImagesToday: today.filter((e) => e.kind === "image" && e.fallback && e.ok).length,
      aiImagesToday: imgToday.filter((i) => i.mode === "live").length,
      proceduralImagesToday: imgToday.filter((i) => i.mode !== "live").length,
      runsToday: runs.filter((r) => Date.parse(r.startedAt) >= startOfDay.getTime()).length,
      failedRunsToday: runs.filter((r) => r.status === "failed" && Date.parse(r.startedAt) >= startOfDay.getTime()).length,
    },
    cards,
    hours,
    recent: [...events].reverse().slice(0, 30),
    storage: {
      backend: env.dataBackend,
      dataDir: path.resolve(env.dataDir),
      bytes: env.dataBackend === "local" ? await dirSize(path.resolve(env.dataDir)) : null,
      usageLogBytes: await usageFileSize(),
      brands: brands.length,
      campaigns: campaigns.length,
      images: images.length,
      exports: exports.length,
    },
    appLimits: [
      { k: "Upload asseta", v: "do 15 MB po datoteci (PNG, JPG, WEBP, PDF)" },
      { k: "Dohvat izvora", v: `timeout ${env.fetchTimeoutMs / 1000} s, do 6 MB, SSRF zaštita` },
      { k: "Faza u jednom zahtjevu", v: "do 300 s (dulje faze nastavljaju autopilot/recept)" },
      { k: "Prompt za besplatni tekst", v: env.pollinationsKey ? "do ~120 000 znakova" : "do ~15 500 znakova (automatsko skraćivanje)" },
    ],
  };
}
export type AdminSnapshot = Awaited<ReturnType<typeof adminSnapshot>>;

/* ───────── live health of free services (cached 30 s, never consumes generation quota) ───────── */

let healthCache: { at: number; data: Health } | null = null;
export type Health = { id: string; name: string; ok: boolean; ms: number; detail: string }[];

async function probe(id: string, name: string, url: string, describe: (j: unknown) => string): Promise<Health[number]> {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    const j = await r.json().catch(() => null);
    return { id, name, ok: r.ok, ms: Date.now() - t0, detail: r.ok ? describe(j) : `HTTP ${r.status}` };
  } catch (e) {
    return { id, name, ok: false, ms: Date.now() - t0, detail: (e as Error).message.slice(0, 80) };
  }
}

export async function serviceHealth(force = false): Promise<Health> {
  if (!force && healthCache && Date.now() - healthCache.at < 30_000) return healthCache.data;
  const data = await Promise.all([
    probe("pollinations", "Pollinations tekst", "https://text.pollinations.ai/models", (j) => (Array.isArray(j) ? `${j.length} modela dostupno` : "dostupno")),
    probe("pollinations-image", "Pollinations slike", "https://image.pollinations.ai/models", (j) => (Array.isArray(j) ? `modeli: ${(j as string[]).slice(0, 4).join(", ")}` : "dostupno")),
    probe("aihorde", "AI Horde", "https://aihorde.net/api/v2/status/models?type=image", (j) => {
      const list = Array.isArray(j) ? (j as { name: string; count: number; eta: number; queued: number }[]) : [];
      const pick = list.filter((m) => ["ICBINP - I Can't Believe It's Not Photography", "Deliberate", "stable_diffusion"].includes(m.name));
      const best = pick.sort((a, b) => a.eta - b.eta)[0];
      return best ? `${pick.reduce((a, m) => a + m.count, 0)} workera · najbrži ETA ~${best.eta} s (${best.name.split(" -")[0]})` : `${list.length} modela`;
    }),
  ]);
  healthCache = { at: Date.now(), data };
  return data;
}
