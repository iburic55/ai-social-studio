import "server-only";
import { promises as fs, createReadStream } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { config, useSupabase } from "../config";
import { AppError } from "../errors";

/**
 * File storage. Local disk by default (data/files/…), Supabase Storage when
 * SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set. Keys are studio-scoped.
 */
export interface FileStorage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(keys: string[]): Promise<void>;
  /** Absolute local path when the file is on local disk (lets FFmpeg read it directly). */
  localPath?(key: string): string;
}

const SAFE = /^[a-zA-Z0-9/_.-]+$/;
function check(key: string) {
  if (!SAFE.test(key) || key.includes("..") || key.startsWith("/")) throw new AppError("Neispravan ključ datoteke", 400);
}

class LocalStorage implements FileStorage {
  constructor(private root: string) {}
  localPath(key: string) {
    check(key);
    return path.join(this.root, "files", key);
  }
  async put(key: string, data: Buffer) {
    const p = this.localPath(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    const tmp = p + ".tmp" + process.pid;
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, p);
  }
  async get(key: string) {
    try {
      return await fs.readFile(this.localPath(key));
    } catch {
      throw new AppError("Datoteka nije pronađena", 404);
    }
  }
  async remove(keys: string[]) {
    await Promise.all(keys.map((k) => fs.rm(this.localPath(k), { force: true })));
  }
  stream(key: string) {
    return createReadStream(this.localPath(key));
  }
}

class SupabaseStorage implements FileStorage {
  private client = createClient(config.supabaseUrl!, config.supabaseServiceKey!, { auth: { persistSession: false } });
  async put(key: string, data: Buffer, contentType: string) {
    check(key);
    const { error } = await this.client.storage.from(config.supabaseBucket).upload(key, data, { contentType, upsert: true });
    if (error) throw new AppError("Spremanje datoteke nije uspjelo: " + error.message, 502);
  }
  async get(key: string) {
    check(key);
    const { data, error } = await this.client.storage.from(config.supabaseBucket).download(key);
    if (error || !data) throw new AppError("Datoteka nije pronađena", 404);
    return Buffer.from(await data.arrayBuffer());
  }
  async remove(keys: string[]) {
    if (keys.length) await this.client.storage.from(config.supabaseBucket).remove(keys);
  }
}

const g = globalThis as unknown as { __sfStorage?: FileStorage };
export function storage(): FileStorage {
  if (!g.__sfStorage) g.__sfStorage = useSupabase() ? new SupabaseStorage() : new LocalStorage(config.dataDir);
  return g.__sfStorage;
}

export const studioKey = (...parts: string[]) => [config.studioId, ...parts].join("/");
