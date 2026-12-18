import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { COOKIE, sessionToken } from "@/lib/auth-token";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const pw = process.env.APP_PASSWORD?.trim();
  if (!pw) return NextResponse.json({ ok: true });
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  const a = Buffer.from(String(password ?? ""));
  const b = Buffer.from(pw);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return NextResponse.json({ error: "Pogrešna lozinka." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await sessionToken(pw), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && req.url.startsWith("https"), path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
