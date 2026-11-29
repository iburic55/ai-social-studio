import { promises as fs } from "node:fs";
import path from "node:path";
import { TABLES, type RowOf, type TableName } from "@/lib/domain/schemas";
import type { Filter, Repository } from "./types";
import { AppError } from "@/lib/util/errors";

type DbShape = { [K in TableName]: RowOf<K>[] } & { _meta: { version: number } };

const emptyDb = (): DbShape =>
  ({
    _meta: { version: 1 },
    ...Object.fromEntries(Object.keys(TABLES).map((t) => [t, []])),
  }) as unknown as DbShape;

function matches(row: Record<string, unknown>, filter?: Record<string, unknown>) {
  if (!filter) return true;
  return Object.entries(filter).every(([k, v]) => v === undefined || row[k] === v);
}

/**
 * File-backed JSON repository for local development and demo mode.
 * - All writes are serialised through a promise queue (no lost updates within one process).
 * - Writes are atomic: data is written to a temp file and renamed.
 * Not intended for multi-instance production deployments — use the Supabase adapter there.
 */
export class LocalJsonRepository implements Repository {
  readonly backend = "local" as const;
  private cache: DbShape | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly file: string;

  constructor(dataDir: string) {
    this.file = path.resolve(dataDir, "db.json");
  }

  private cacheMtime = -1;

  private async load(): Promise<DbShape> {
    // Re-read when another module instance or process changed the file. Next.js
    // dev keeps separate module instances for route handlers and pages, so an
    // in-memory cache alone would serve stale data (e.g. a fresh campaign → 404).
    let mtime = -1;
    try {
      mtime = (await fs.stat(this.file)).mtimeMs;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    if (this.cache && mtime === this.cacheMtime) return this.cache;
    this.cacheMtime = mtime;
    try {
      const raw = await fs.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw) as DbShape;
      // add tables introduced after the file was created
      for (const t of Object.keys(TABLES) as TableName[]) if (!Array.isArray(parsed[t])) (parsed as Record<string, unknown>)[t] = [];
      this.cache = parsed;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      this.cache = emptyDb();
    }
    return this.cache;
  }

  private async persist(db: DbShape) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(db));
    // Windows: rename fails with EPERM/EBUSY/EACCES while another process has the file open → retry briefly
    for (let i = 0; ; i++) {
      try {
        await fs.rename(tmp, this.file);
        break;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (i >= 12 || !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) throw err;
        await new Promise((r) => setTimeout(r, 25 * (i + 1)));
      }
    }
    this.cacheMtime = (await fs.stat(this.file)).mtimeMs;
  }

  private mutate<R>(fn: (db: DbShape) => R): Promise<R> {
    const run = this.queue.then(async () => {
      const db = await this.load();
      const result = fn(db);
      await this.persist(db);
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private validate<T extends TableName>(table: T, row: unknown): RowOf<T> {
    const parsed = TABLES[table].safeParse(row);
    if (!parsed.success) {
      throw new AppError(`Neispravan zapis za tablicu ${table}`, 422, "validation_error", parsed.error.issues);
    }
    return parsed.data as RowOf<T>;
  }

  async list<T extends TableName>(table: T, filter?: Filter<T>) {
    await this.queue;
    const db = await this.load();
    return structuredClone((db[table] as unknown as RowOf<T>[]).filter((r) => matches(r as Record<string, unknown>, filter as Record<string, unknown>)));
  }

  async get<T extends TableName>(table: T, id: string) {
    await this.queue;
    const db = await this.load();
    const row = (db[table] as unknown as Array<RowOf<T> & { id: string }>).find((r) => r.id === id);
    return row ? structuredClone(row) : null;
  }

  insert<T extends TableName>(table: T, row: RowOf<T>) {
    const valid = this.validate(table, row);
    return this.mutate((db) => {
      const rows = db[table] as unknown as Array<RowOf<T> & { id: string }>;
      if (rows.some((r) => r.id === (valid as { id: string }).id)) throw new AppError(`Duplikat ID-a u ${table}`, 409, "conflict");
      rows.push(valid as RowOf<T> & { id: string });
      return structuredClone(valid);
    });
  }

  insertMany<T extends TableName>(table: T, rows: RowOf<T>[]) {
    const valid = rows.map((r) => this.validate(table, r));
    return this.mutate((db) => {
      (db[table] as unknown as RowOf<T>[]).push(...valid);
      return structuredClone(valid);
    });
  }

  update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>) {
    return this.mutate((db) => {
      const rows = db[table] as unknown as Array<RowOf<T> & { id: string }>;
      const idx = rows.findIndex((r) => r.id === id);
      if (idx < 0) throw new AppError(`Zapis ${id} ne postoji u ${table}`, 404, "not_found");
      const next = this.validate(table, { ...rows[idx], ...patch, id });
      rows[idx] = next as RowOf<T> & { id: string };
      return structuredClone(next);
    });
  }

  remove<T extends TableName>(table: T, id: string) {
    return this.mutate((db) => {
      const rows = db[table] as unknown as Array<{ id: string }>;
      const idx = rows.findIndex((r) => r.id === id);
      if (idx >= 0) rows.splice(idx, 1);
    });
  }

  removeWhere<T extends TableName>(table: T, filter: Filter<T>) {
    return this.mutate((db) => {
      const rows = db[table] as unknown as Array<Record<string, unknown>>;
      const keep = rows.filter((r) => !matches(r, filter as Record<string, unknown>));
      const removed = rows.length - keep.length;
      (db as Record<string, unknown>)[table] = keep;
      return removed;
    });
  }
}
