import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/util/errors";

export interface FileStorage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const SAFE_KEY = /^[a-zA-Z0-9/_.-]+$/;
function assertSafeKey(key: string) {
  if (!SAFE_KEY.test(key) || key.includes("..") || key.startsWith("/")) throw new AppError("Neispravan ključ datoteke", 400);
}

export class LocalFileStorage implements FileStorage {
  constructor(private readonly root: string) {}
  private resolve(key: string) {
    assertSafeKey(key);
    return path.resolve(this.root, "files", key);
  }
  async put(key: string, data: Buffer) {
    const p = this.resolve(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
  }
  async get(key: string) {
    try {
      return await fs.readFile(this.resolve(key));
    } catch {
      throw new AppError("Datoteka nije pronađena", 404, "not_found");
    }
  }
  async remove(key: string) {
    await fs.rm(this.resolve(key), { force: true });
  }
}

export class SupabaseFileStorage implements FileStorage {
  constructor(
    private readonly client: SupabaseClient,
    private readonly bucket: string,
  ) {}
  async put(key: string, data: Buffer, contentType: string) {
    assertSafeKey(key);
    const { error } = await this.client.storage.from(this.bucket).upload(key, data, { contentType, upsert: true });
    if (error) throw new AppError(`Upload nije uspio: ${error.message}`, 502);
  }
  async get(key: string) {
    assertSafeKey(key);
    const { data, error } = await this.client.storage.from(this.bucket).download(key);
    if (error || !data) throw new AppError("Datoteka nije pronađena", 404, "not_found");
    return Buffer.from(await data.arrayBuffer());
  }
  async remove(key: string) {
    assertSafeKey(key);
    await this.client.storage.from(this.bucket).remove([key]);
  }
}
