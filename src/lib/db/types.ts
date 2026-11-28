import type { RowOf, TableName } from "@/lib/domain/schemas";

export type Filter<T extends TableName> = Partial<Pick<RowOf<T>, Extract<keyof RowOf<T>, string>>>;

/**
 * Minimal persistence contract. Both the local JSON store and the Supabase
 * adapter implement it, so business logic never depends on a concrete backend.
 * Rows are validated with the table's Zod schema on every write.
 */
export interface Repository {
  readonly backend: "local" | "supabase";
  list<T extends TableName>(table: T, filter?: Filter<T>): Promise<RowOf<T>[]>;
  get<T extends TableName>(table: T, id: string): Promise<RowOf<T> | null>;
  insert<T extends TableName>(table: T, row: RowOf<T>): Promise<RowOf<T>>;
  insertMany<T extends TableName>(table: T, rows: RowOf<T>[]): Promise<RowOf<T>[]>;
  update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>): Promise<RowOf<T>>;
  remove<T extends TableName>(table: T, id: string): Promise<void>;
  removeWhere<T extends TableName>(table: T, filter: Filter<T>): Promise<number>;
}
