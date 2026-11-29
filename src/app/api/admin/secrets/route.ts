import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api";
import { deleteSecret, getVaultSecret, hasAdminPassword, issueSession, listSecrets, SECRET_NAMES, SESSION_COOKIE, setSecret, setupAdminPassword, validateSecret, verifyAdminPassword, verifySession, type SecretName } from "@/lib/secrets/vault";
import { AppError } from "@/lib/util/errors";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store, max-age=0", pragma: "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

function readCookie(req: Request, name: string) {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

/** CSRF: state-changing requests must come from this origin (SameSite=Strict cookie is the second layer). */
function assertSameOrigin(req: Request) {
  const host = req.headers.get("host");
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (site && !["same-origin", "none"].includes(site)) throw new AppError("Zahtjev s drugog izvora je odbijen.", 403, "csrf");
  if (origin) {
    let o: URL;
    try {
      o = new URL(origin);
    } catch {
      throw new AppError("Neispravan Origin.", 403, "csrf");
    }
    if (o.host !== host) throw new AppError("Zahtjev s drugog izvora je odbijen.", 403, "csrf");
  } else if (!site) {
    throw new AppError("Nedostaje Origin zaglavlje.", 403, "csrf");
  }
}

function json(data: unknown, init?: { status?: number; session?: { token: string; maxAge: number } | "clear"; secure?: boolean }) {
  const res = NextResponse.json(data, { status: init?.status ?? 200, headers: NO_STORE });
  if (init?.session) {
    res.cookies.set(SESSION_COOKIE, init.session === "clear" ? "" : init.session.token, {
      httpOnly: true,
      sameSite: "strict",
      secure: Boolean(init.secure),
      path: "/api/admin/secrets",
      maxAge: init.session === "clear" ? 0 : init.session.maxAge,
    });
  }
  return res;
}

const isHttps = (req: Request) => new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";

export async function GET(req: Request) {
  try {
    return json({ ...listSecrets(), session: verifySession(readCookie(req, SESSION_COOKIE)) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setup"), password: z.string().max(256) }),
  z.object({ action: z.literal("login"), password: z.string().max(256) }),
  z.object({ action: z.literal("logout") }),
  z.object({ action: z.literal("set"), name: z.enum(SECRET_NAMES), value: z.string().max(600) }),
  z.object({ action: z.literal("delete"), name: z.enum(SECRET_NAMES) }),
  z.object({ action: z.literal("test"), name: z.enum(SECRET_NAMES) }),
]);

/** Cheapest authenticated call per provider (lists models; generates nothing, costs nothing). */
async function testKey(name: SecretName, key: string): Promise<{ ok: boolean; status: number | null; message: string }> {
  const req: Record<SecretName, [string, Record<string, string>] | null> = {
    ANTHROPIC_API_KEY: ["https://api.anthropic.com/v1/models?limit=1", { "x-api-key": key, "anthropic-version": "2023-06-01" }],
    GEMINI_API_KEY: ["https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { "x-goog-api-key": key }],
    GROQ_API_KEY: ["https://api.groq.com/openai/v1/models", { authorization: `Bearer ${key}` }],
    OPENAI_API_KEY: ["https://api.openai.com/v1/models", { authorization: `Bearer ${key}` }],
    POLLINATIONS_API_KEY: null,
  };
  const r = req[name];
  if (!r) return { ok: true, status: null, message: "Ovaj provider nema besplatan endpoint za provjeru — ključ će se koristiti pri sljedećem generiranju." };
  try {
    const res = await fetch(r[0], { headers: r[1], signal: AbortSignal.timeout(10_000), cache: "no-store" });
    await res.body?.cancel().catch(() => undefined);
    return { ok: res.ok, status: res.status, message: res.ok ? "Ključ radi." : res.status === 401 || res.status === 403 ? "Ključ je odbijen (neispravan ili bez prava)." : `Provider je vratio HTTP ${res.status}.` };
  } catch {
    return { ok: false, status: null, message: "Provider nije dostupan." };
  }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const body = Body.parse(await req.json().catch(() => ({})));
    const secure = isHttps(req);
    const authed = verifySession(readCookie(req, SESSION_COOKIE));

    if (body.action === "setup") {
      if (hasAdminPassword()) throw new AppError("Admin lozinka je već postavljena — prijavi se.", 409);
      try {
        setupAdminPassword(body.password);
      } catch (e) {
        throw new AppError((e as Error).message, 422);
      }
      return json({ ok: true }, { session: issueSession(), secure });
    }
    if (body.action === "login") {
      const r = verifyAdminPassword(body.password);
      if (!r.ok) throw new AppError(r.retryInMs ? `Previše pokušaja. Pokušaj ponovno za ${Math.ceil(r.retryInMs / 1000)} s.` : "Pogrešna lozinka.", r.retryInMs ? 429 : 401);
      return json({ ok: true }, { session: issueSession(), secure });
    }
    if (body.action === "logout") return json({ ok: true }, { session: "clear", secure });

    if (!authed) throw new AppError("Sesija je istekla — ponovno upiši admin lozinku.", 401, "unauthorized");

    if (body.action === "set") {
      const v = validateSecret(body.name, body.value);
      if (!v.ok) throw new AppError(v.error, 422);
      const meta = setSecret(v.name, v.value);
      return json({ ok: true, ...meta, test: await testKey(v.name, v.value) });
    }
    if (body.action === "delete") {
      deleteSecret(body.name);
      return json({ ok: true });
    }
    // test
    const key = process.env[body.name] || getVaultSecret(body.name);
    if (!key) throw new AppError("Ključ nije postavljen.", 404);
    return json({ ok: true, test: await testKey(body.name, key) });
  } catch (e) {
    // never echo request bodies (they may contain a key)
    const res = errorResponse(e);
    Object.entries(NO_STORE).forEach(([k, v]) => res.headers.set(k, v));
    return res;
  }
}
