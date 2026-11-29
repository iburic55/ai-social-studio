import "server-only";
import { cache } from "react";
import { LocalJsonRepository } from "@/lib/db/local";
import { SupabaseRepository } from "@/lib/db/supabase";
import type { Repository } from "@/lib/db/types";
import { LocalFileStorage, SupabaseFileStorage, type FileStorage } from "@/lib/storage";
import { serverEnv } from "@/lib/util/env";
import { AppError } from "@/lib/util/errors";

export type AppUser = { id: string; email: string; name: string };
export type AppContext = { user: AppUser; repo: Repository; storage: FileStorage };

export const LOCAL_USER: AppUser = { id: "local-user", email: "local@ai-social-studio.dev", name: "Lokalni korisnik" };

const localCache = new Map<string, AppContext>();

/** Context for local mode (also used by tests and seed scripts). */
export function createLocalContext(dataDir: string, user: AppUser = LOCAL_USER): AppContext {
  const key = `${dataDir}::${user.id}`;
  let ctx = localCache.get(key);
  if (!ctx) {
    ctx = { user, repo: new LocalJsonRepository(dataDir), storage: new LocalFileStorage(dataDir) };
    localCache.set(key, ctx);
  }
  return ctx;
}

/** Resolve the request context (server components and route handlers only). */
export async function getContext(): Promise<AppContext> {
  const env = serverEnv();
  if (env.dataBackend === "local") return createLocalContext(env.dataDir);

  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new AppError("DATA_BACKEND=supabase, ali NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY nisu postavljeni", 500, "misconfigured");
  }
  const { client, data, error } = await currentSupabaseUser();
  if (error || !data.user) throw new AppError("Prijava je potrebna", 401, "unauthorized");
  return {
    user: { id: data.user.id, email: data.user.email ?? "", name: (data.user.user_metadata?.name as string) ?? "" },
    repo: new SupabaseRepository(client),
    storage: new SupabaseFileStorage(client, env.supabaseBucket),
  };
}

/**
 * One auth check per request: layout, page and feature loading share this result
 * (React cache is per server render; in route handlers it simply runs once per call).
 */
export const currentSupabaseUser = cache(async () => {
  const client = await supabaseServerClient();
  const { data, error } = await client.auth.getUser();
  return { client, data, error };
});

/** Cookie-bound Supabase client for server components and route handlers (RLS applies as the signed-in user). */
export async function supabaseServerClient() {
  const env = serverEnv();
  const { createServerClient } = await import("@supabase/ssr");
  const { cookies } = await import("next/headers");
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* called from a Server Component — middleware refreshes the session */
        }
      },
    },
  });
}

/** For server components: redirect to /login when a Supabase session is missing. */
export async function requireContext(): Promise<AppContext> {
  try {
    return await getContext();
  } catch (e) {
    if (e instanceof AppError && e.status === 401) {
      const { redirect } = await import("next/navigation");
      redirect("/login");
    }
    throw e;
  }
}
