import { readFileSync, readdirSync } from "node:fs";
import { TABLES } from "../src/lib/domain/schemas";
const sql = readdirSync("supabase/migrations").sort().map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n").replace(/\r/g, "");
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
let missing = 0;
for (const [t, schema] of Object.entries(TABLES)) {
  const block = sql.match(new RegExp(String.raw`create table if not exists public\.${t} \(([\s\S]*?)\n\);`))?.[1] ?? "";
  const alters = [...sql.matchAll(new RegExp(String.raw`alter table public\.${t} add column if not exists (\w+)`, "g"))].map((m) => m[1]);
  if (!block) { console.log(`TABLE MISSING: ${t}`); missing++; continue; }
  const cols = new Set([...block.matchAll(/^\s+"?(\w+)"?\s/gm)].map((m) => m[1]).concat(alters));
  const keys = Object.keys((schema as unknown as { shape: Record<string, unknown> }).shape);
  const miss = keys.map(snake).filter((k) => !cols.has(k));
  if (miss.length) { console.log(`${t}: ${miss.join(", ")}`); missing += miss.length; }
}
console.log(missing ? `${missing} nedostaje` : "sve kolone postoje");
