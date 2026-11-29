import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_FEATURES, EXTRAS } from "@/lib/features";

describe("feature switches", () => {
  it("defaults every extra to off, persists changes and rejects unknown keys", async () => {
    process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "ass-feat-"));
    const { getFeatures, setFeatures } = await import("@/lib/services/feature-settings");
    expect(getFeatures()).toEqual(DEFAULT_FEATURES);
    expect(EXTRAS.every((f) => DEFAULT_FEATURES[f.key] === false)).toBe(true);
    const next = setFeatures({ calendar: true, assistant: true });
    expect(next.calendar && next.assistant).toBe(true);
    expect(next.search).toBe(false);
    expect(JSON.parse(readFileSync(path.join(process.env.DATA_DIR!, "features.json"), "utf8")).calendar).toBe(true);
    expect(getFeatures().calendar).toBe(true);
    expect(() => setFeatures({ hacked: true })).toThrow();
    expect(() => setFeatures({ calendar: "yes" })).toThrow();
  });
});
