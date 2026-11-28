import type { SupabaseClient } from "@supabase/supabase-js";
import { TABLES, type RowOf, type TableName } from "@/lib/domain/schemas";
import type { Filter, Repository } from "./types";
import { AppError } from "@/lib/util/errors";

/** Top-level camelCase <-> snake_case. Nested JSON (jsonb columns) is stored as-is. */
const toSnake = (k: string) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const toCamel = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const mapKeys = (o: Record<string, unknown>, f: (k: string) => string) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [f(k), v]));

/**
 * Supabase (PostgREST) repository. It is constructed with a *user-scoped*
 * client (anon key + the user's session cookie), so Row Level Security in
 * `supabase/migrations/0001_init.sql` enforces tenant isolation in the database,
 * not only in application code.
 */
export class SupabaseRepository implements Repository {
  readonly backend = "supabase" as const;
  constructor(private readonly client: SupabaseClient) {}

  private fail(op: string, table: string, error: { message: string; code?: string } | null): never {
    throw new AppError(`Supabase ${op} na ${table} nije uspio: ${error?.message ?? "nepoznata greška"}`, 502, "db_error");
  }

  private parse<T extends TableName>(table: T, row: Record<string, unknown>): RowOf<T> {
    return TABLES[table].parse(mapKeys(row, toCamel)) as RowOf<T>;
  }

  async list<T extends TableName>(table: T, filter?: Filter<T>) {
    let q = this.client.from(table).select("*");
    for (const [k, v] of Object.entries(filter ?? {})) if (v !== undefined) q = q.eq(toSnake(k), v as never);
    const { data, error } = await q.order("created_at", { ascending: true });
    if (error) this.fail("select", table, error);
    return (data ?? []).map((r) => this.parse(table, r));
  }

  async get<T extends TableName>(table: T, id: string) {
    const { data, error } = await this.client.from(table).select("*").eq("id", id).maybeSingle();
    if (error) this.fail("select", table, error);
    return data ? this.parse(table, data) : null;
  }

  async insert<T extends TableName>(table: T, row: RowOf<T>) {
    const valid = TABLES[table].parse(row) as Record<string, unknown>;
    const { data, error } = await this.client.from(table).insert(mapKeys(valid, toSnake)).select("*").single();
    if (error) this.fail("insert", table, error);
    return this.parse(table, data);
  }

  async insertMany<T extends TableName>(table: T, rows: RowOf<T>[]) {
    if (!rows.length) return [];
    const valid = rows.map((r) => mapKeys(TABLES[table].parse(r) as Record<string, unknown>, toSnake));
    const { data, error } = await this.client.from(table).insert(valid).select("*");
    if (error) this.fail("insert", table, error);
    return (data ?? []).map((r) => this.parse(table, r));
  }

  async update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>) {
    const current = await this.get(table, id);
    if (!current) throw new AppError(`Zapis ${id} ne postoji u ${table}`, 404, "not_found");
    const next = TABLES[table].parse({ ...current, ...patch, id }) as Record<string, unknown>;
    const { data, error } = await this.client.from(table).update(mapKeys(next, toSnake)).eq("id", id).select("*").single();
    if (error) this.fail("update", table, error);
    return this.parse(table, data);
  }

  async remove<T extends TableName>(table: T, id: string) {
    const { error } = await this.client.from(table).delete().eq("id", id);
    if (error) this.fail("delete", table, error);
  }

  async removeWhere<T extends TableName>(table: T, filter: Filter<T>) {
    const entries = Object.entries(filter).filter(([, v]) => v !== undefined);
    if (!entries.length) throw new AppError("removeWhere bez filtera nije dopušten", 400);
    let q = this.client.from(table).delete({ count: "exact" });
    for (const [k, v] of entries) q = q.eq(toSnake(k), v as never);
    const { error, count } = await q;
    if (error) this.fail("delete", table, error);
    return count ?? 0;
  }
}
