import "server-only";
import { config, useSupabase } from "../config";
import { LocalRepo } from "./local";
import { SupabaseRepo } from "./supabase";
import type { Repo } from "./types";
import type { Brand } from "@/lib/types";
import { DEFAULT_BRAND } from "@/lib/catalog";

const g = globalThis as unknown as { __sfRepo?: Repo };
export function repo(): Repo {
  if (!g.__sfRepo) g.__sfRepo = useSupabase() ? new SupabaseRepo(config.supabaseUrl!, config.supabaseServiceKey!, config.studioId) : new LocalRepo(config.dataDir);
  return g.__sfRepo;
}

export async function getBrand(): Promise<Brand> {
  return { ...DEFAULT_BRAND, ...((await repo().getBrand()) ?? {}) };
}
