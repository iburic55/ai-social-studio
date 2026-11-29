import { appendFile, mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

/**
 * Append-only usage log of every AI call (data/usage.jsonl). Feeds the admin dashboard:
 * calls per provider, success rate, latency, rate-limit hits, fallbacks and the latest
 * rate-limit headers a provider returned (e.g. Groq x-ratelimit-remaining-*).
 * Never stores prompts, outputs or keys.
 */
export type UsageEvent = {
  t: string;
  provider: string;
  kind: "text" | "image";
  ok: boolean;
  ms: number;
  model?: string;
  status?: number;
  rateLimited?: boolean;
  fallback?: boolean;
  promptChars?: number;
  tokensIn?: number;
  tokensOut?: number;
  limits?: Record<string, string>;
  error?: string;
  template?: string;
};

const file = () => path.resolve(process.env.DATA_DIR || "./data", "usage.jsonl");
let dirReady = false;

export function recordUsage(e: Omit<UsageEvent, "t"> & { t?: string }) {
  if (process.env.VITEST) return; // keep test runs out of the real log
  const line = JSON.stringify({ t: new Date().toISOString(), ...e, error: e.error?.slice(0, 240) }) + "\n";
  (async () => {
    if (!dirReady) {
      await mkdir(path.dirname(file()), { recursive: true });
      dirReady = true;
    }
    await appendFile(file(), line, "utf8");
  })().catch(() => undefined);
}

export async function readUsage(sinceMs = 7 * 24 * 3600_000): Promise<UsageEvent[]> {
  try {
    const raw = await readFile(file(), "utf8");
    const since = Date.now() - sinceMs;
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l) as UsageEvent;
        } catch {
          return null;
        }
      })
      .filter((e): e is UsageEvent => Boolean(e) && Date.parse(e!.t) >= since);
  } catch {
    return [];
  }
}

export async function usageFileSize() {
  return stat(file()).then((s) => s.size).catch(() => 0);
}

/** Rate-limit headers worth keeping (OpenAI-compatible providers, Groq, Pollinations). */
export function pickLimitHeaders(h: Headers): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  h.forEach((v, k) => {
    if (/^x-ratelimit-|^ratelimit-|^retry-after$/i.test(k)) out[k.toLowerCase()] = v;
  });
  return Object.keys(out).length ? out : undefined;
}
