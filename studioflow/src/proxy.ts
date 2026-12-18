import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, sessionToken } from "@/lib/auth-token";

/**
 * Optional password gate. If APP_PASSWORD is set, every page and API call needs a
 * valid session cookie (set by /login). Leave it empty for local use on your computer.
 * SaaS version: replace with Supabase Auth (per-user accounts, studio membership).
 */
export async function proxy(req: NextRequest) {
  const pw = process.env.APP_PASSWORD?.trim();
  if (!pw) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname === "/login" || pathname === "/api/login" || pathname.startsWith("/fonts/") || pathname === "/icon.svg") return NextResponse.next();
  if (req.cookies.get(COOKIE)?.value === (await sessionToken(pw))) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Prijavite se." }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
