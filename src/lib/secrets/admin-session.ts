import "server-only";
import { cookies } from "next/headers";
import { AppError } from "@/lib/util/errors";
import { serverEnv } from "@/lib/util/env";
import { hasAdminPassword, SESSION_COOKIE, sessionRemaining, verifySession } from "./vault";

/** Server-component gate for /admin: is the admin password set, and does this browser hold a live session? */
export async function adminGate() {
  // hosted (Supabase): the whole app already requires the owner's Supabase login
  if (serverEnv().dataBackend === "supabase") return { configured: true, authed: true, remainingMs: 0, hosted: true };
  const token = (await cookies()).getAll(SESSION_COOKIE).map((c) => c.value).find((t) => verifySession(t, false));
  const configured = hasAdminPassword();
  const authed = configured && Boolean(token) && verifySession(token); // opening the page counts as activity
  return { configured, authed, remainingMs: authed ? sessionRemaining(token) : 0, hosted: false };
}

/** Route-handler guard: throws 401 unless a valid admin session cookie is present (only once a password exists). */
export function requireAdminSession(req: Request, touch = true) {
  if (serverEnv().dataBackend === "supabase") return;
  if (!hasAdminPassword()) return;
  const raw = req.headers.get("cookie") ?? "";
  const tokens = raw
    .split(/;\s*/)
    .map((p) => p.split("="))
    .filter(([k]) => k === SESSION_COOKIE)
    .map(([, v]) => {
      try {
        return decodeURIComponent(v ?? "");
      } catch {
        return "";
      }
    });
  if (!tokens.some((t) => verifySession(t, touch))) {
    throw new AppError("Admin sesija je istekla — prijavi se ponovno.", 401, "unauthorized");
  }
}
