import { NextResponse, type NextRequest } from "next/server";

/**
 * Global security layer (Next.js 16 "proxy", formerly middleware).
 *
 * 1. DNS-rebinding protection: only known Host headers are served (localhost by default,
 *    extend with ALLOWED_HOSTS="studio.example.com,10.0.0.5:3000").
 * 2. CSRF protection for every state-changing API call: the request must come from this
 *    origin (Sec-Fetch-Site / Origin) and carry a JSON or multipart body — this blocks
 *    "simple" cross-site form/text-plain posts to the local API from any web page.
 * 3. Security headers on every response (CSP, no framing, nosniff, strict referrer, COOP,
 *    permissions policy).
 */

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
const dev = process.env.NODE_ENV !== "production";

function hostAllowed(host: string | null) {
  if (!host) return false;
  const extra = [
    ...(process.env.ALLOWED_HOSTS ?? "").split(","),
    // Vercel sets these for every deployment (production domain, branch and deployment URLs)
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "",
    process.env.VERCEL_BRANCH_URL ?? "",
    process.env.VERCEL_URL ?? "",
  ]
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const h = host.toLowerCase();
  const name = h.startsWith("[") ? h.slice(0, h.indexOf("]") + 1) : h.split(":")[0];
  if (LOCAL.has(name) || extra.includes(h) || extra.includes(name)) return true;
  // hosted deployments (Supabase backend) must list their domain; LAN dev via `npm run dev:lan`
  return process.env.ALLOW_ANY_HOST === "1";
}

function csp() {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${process.env.NEXT_PUBLIC_SUPABASE_URL ? ` ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin}` : ""}${dev ? " ws: wss:" : ""}`,
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function secure(res: NextResponse) {
  res.headers.set("Content-Security-Policy", csp());
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  return res;
}

const deny = (status: number, error: string, code: string) => secure(NextResponse.json({ error, code }, { status }));

/** Pages reachable without a session in hosted (Supabase) mode. */
const PUBLIC = /^\/(login|offline\.html|sw\.js|manifest\.webmanifest|icons\/|_next\/|favicon)/;

/**
 * Hosted mode: refresh the Supabase session cookie on every request and send signed-out visitors to /login
 * (API routes answer 401 themselves). Local mode: no-op.
 */
async function supabaseGate(req: NextRequest, res: NextResponse): Promise<NextResponse> {
  if (process.env.DATA_BACKEND !== "supabase" || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return res;
  const { createServerClient } = await import("@supabase/ssr");
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) => res.cookies.set(name, value, options)),
    },
  });
  const { data } = await supabase.auth.getUser();
  const { pathname } = req.nextUrl;
  if (!data.user && !pathname.startsWith("/api/") && !PUBLIC.test(pathname)) {
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    to.search = "";
    const redirect = NextResponse.redirect(to);
    res.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return res;
}

export async function proxy(req: NextRequest) {
  if (!hostAllowed(req.headers.get("host"))) {
    return deny(421, "Nepoznat host. Dodaj ga u ALLOWED_HOSTS ako je ovo tvoj server.", "host_not_allowed");
  }
  const { pathname } = req.nextUrl;
  const method = req.method.toUpperCase();
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    const site = req.headers.get("sec-fetch-site");
    const origin = req.headers.get("origin");
    const host = req.headers.get("host");
    let sameOrigin = false;
    if (site) sameOrigin = site === "same-origin" || site === "none";
    else if (origin) {
      try {
        sameOrigin = new URL(origin).host === host;
      } catch {
        sameOrigin = false;
      }
    } else sameOrigin = true; // non-browser client (curl, scripts) — browsers always send one of the two
    if (origin && sameOrigin) {
      try {
        sameOrigin = new URL(origin).host === host;
      } catch {
        sameOrigin = false;
      }
    }
    if (!sameOrigin) return deny(403, "Zahtjev s drugog izvora je odbijen (CSRF zaštita).", "csrf");
    const type = (req.headers.get("content-type") ?? "").toLowerCase();
    const hasBody = req.headers.get("content-length") !== "0" && (req.headers.has("content-length") || req.headers.has("transfer-encoding"));
    if (hasBody && type && !type.startsWith("application/json") && !type.startsWith("multipart/form-data")) {
      return deny(415, "Podržani su samo JSON i multipart zahtjevi.", "unsupported_media_type");
    }
  }
  return secure(await supabaseGate(req, NextResponse.next({ request: req })));
}

export const config = {
  // everything except static assets
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
