import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DEFAULT_FEATURES, EXTRAS, type Features } from "@/lib/features";
import { serverEnv } from "@/lib/util/env";
import { AppError } from "@/lib/util/errors";

/**
 * Feature switches are stored per installation:
 *   local    → data/features.json
 *   supabase → the signed-in user's auth metadata (no extra table; works on read-only hosts like Vercel)
 */

const file = () => path.join(path.resolve(process.env.DATA_DIR || "./data"), "features.json");

const merge = (raw: Partial<Features> | null | undefined): Features => {
  const out = { ...DEFAULT_FEATURES };
  for (const f of EXTRAS) if (raw && typeof raw[f.key] === "boolean") out[f.key] = raw[f.key]!;
  return out;
};

/** Local file (sync) — used by tests and local mode. */
export function getFeatures(): Features {
  try {
    return existsSync(file()) ? merge(JSON.parse(readFileSync(file(), "utf8"))) : { ...DEFAULT_FEATURES };
  } catch {
    return { ...DEFAULT_FEATURES };
  }
}

const Patch = z.object(Object.fromEntries(EXTRAS.map((f) => [f.key, z.boolean().optional()])) as Record<keyof Features, z.ZodOptional<z.ZodBoolean>>).strict();

export function setFeatures(raw: unknown): Features {
  const patch = Patch.parse(raw);
  const next = { ...getFeatures(), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => typeof v === "boolean")) } as Features;
  mkdirSync(path.dirname(file()), { recursive: true });
  const tmp = `${file()}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2));
  renameSync(tmp, file());
  return next;
}

/** Backend-aware read: never throws (signed-out visitors get the defaults). */
export async function loadFeatures(): Promise<Features> {
  if (serverEnv().dataBackend !== "supabase") return getFeatures();
  try {
    const { supabaseServerClient } = await import("@/lib/context");
    const { data } = await (await supabaseServerClient()).auth.getUser();
    return merge(data.user?.user_metadata?.features as Partial<Features> | undefined);
  } catch {
    return { ...DEFAULT_FEATURES };
  }
}

export async function saveFeatures(raw: unknown): Promise<Features> {
  if (serverEnv().dataBackend !== "supabase") return setFeatures(raw);
  const patch = Patch.parse(raw);
  const { supabaseServerClient } = await import("@/lib/context");
  const client = await supabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) throw new AppError("Prijava je potrebna", 401, "unauthorized");
  const next = { ...merge(data.user.user_metadata?.features as Partial<Features> | undefined), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => typeof v === "boolean")) } as Features;
  const { error } = await client.auth.updateUser({ data: { features: next } });
  if (error) throw new AppError(`Postavke nisu spremljene: ${error.message}`, 502);
  return next;
}
