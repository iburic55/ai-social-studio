import { lookup } from "node:dns/promises";
import net from "node:net";

export type FetchResult =
  | { ok: true; url: string; finalUrl: string; status: number; contentType: string; body: Buffer; fetchedAt: string }
  | { ok: false; url: string; status: number | null; reason: "blocked" | "unavailable" | "invalid_url" | "too_large" | "timeout"; error: string; fetchedAt: string };

const MAX_BYTES = 6 * 1024 * 1024;

function isPrivateIp(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v === "::";
}

/** Hosts that require login / block bots. We record them honestly as unavailable instead of pretending. */
const LOGIN_WALLED = [/(^|\.)instagram\.com$/i, /(^|\.)facebook\.com$/i, /(^|\.)tiktok\.com$/i];

export function validateUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.username || u.password) return null;
    return u;
  } catch {
    return null;
  }
}

/**
 * SSRF-hardened fetch for public research sources:
 * http(s) only, no credentials in URL, DNS-resolved private ranges rejected,
 * manual redirect handling (each hop re-validated), size + time limits.
 */
export async function safeFetch(
  rawUrl: string,
  opts: { userAgent: string; timeoutMs: number; accept?: string; maxRedirects?: number; allowPrivate?: boolean },
): Promise<FetchResult> {
  const fetchedAt = new Date().toISOString();
  let current = validateUrl(rawUrl);
  if (!current) return { ok: false, url: rawUrl, status: null, reason: "invalid_url", error: "URL mora biti http(s) bez korisničkih podataka", fetchedAt };
  if (LOGIN_WALLED.some((r) => r.test(current!.hostname))) {
    return {
      ok: false,
      url: rawUrl,
      status: null,
      reason: "blocked",
      error: "Platforma zahtijeva prijavu / ne dopušta automatizirani dohvat. Za analizu feeda potreban je službeni API (Meta Graph API) ili ručno dodani primjeri objava.",
      fetchedAt,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  try {
    for (let hop = 0; hop <= (opts.maxRedirects ?? 5); hop++) {
      if (!opts.allowPrivate) {
        const host = current.hostname.replace(/^\[|\]$/g, "");
        const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
        if (addrs.some((a) => isPrivateIp(a.address))) {
          return { ok: false, url: rawUrl, status: null, reason: "blocked", error: "Adresa se razrješava u privatnu mrežu — odbijeno", fetchedAt };
        }
      }
      const res = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": opts.userAgent, accept: opts.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5", "accept-language": "hr,en;q=0.8" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        const next = validateUrl(new URL(res.headers.get("location")!, current).toString());
        if (!next) return { ok: false, url: rawUrl, status: res.status, reason: "invalid_url", error: "Neispravno preusmjeravanje", fetchedAt };
        current = next;
        continue;
      }
      if (!res.ok) return { ok: false, url: rawUrl, status: res.status, reason: "unavailable", error: `HTTP ${res.status}`, fetchedAt };
      const len = Number(res.headers.get("content-length") || 0);
      if (len > MAX_BYTES) return { ok: false, url: rawUrl, status: res.status, reason: "too_large", error: "Odgovor je prevelik", fetchedAt };
      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_BYTES) {
            controller.abort();
            return { ok: false, url: rawUrl, status: res.status, reason: "too_large", error: "Odgovor je prevelik", fetchedAt };
          }
          chunks.push(value);
        }
      }
      return { ok: true, url: rawUrl, finalUrl: current.toString(), status: res.status, contentType: res.headers.get("content-type") || "", body: Buffer.concat(chunks), fetchedAt };
    }
    return { ok: false, url: rawUrl, status: null, reason: "unavailable", error: "Previše preusmjeravanja", fetchedAt };
  } catch (err) {
    const aborted = (err as Error).name === "AbortError";
    return { ok: false, url: rawUrl, status: null, reason: aborted ? "timeout" : "unavailable", error: aborted ? "Isteklo vrijeme dohvata" : (err as Error).message, fetchedAt };
  } finally {
    clearTimeout(timer);
  }
}
