import "server-only";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { DEFAULT_FEATURES, EXTRAS, type Features } from "@/lib/features";

const file = () => path.join(path.resolve(process.env.DATA_DIR || "./data"), "features.json");

export function getFeatures(): Features {
  try {
    if (!existsSync(file())) return { ...DEFAULT_FEATURES };
    const raw = JSON.parse(readFileSync(file(), "utf8")) as Partial<Features>;
    const out = { ...DEFAULT_FEATURES };
    for (const f of EXTRAS) if (typeof raw[f.key] === "boolean") out[f.key] = raw[f.key]!;
    return out;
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
