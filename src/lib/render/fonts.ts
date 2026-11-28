import { readFileSync } from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";

export type FontRole = "display" | "displayMedium" | "body" | "bodyStrong";

const FILES: Record<FontRole, { file: string; family: string; weight: 400 | 500 | 600 | 700 }> = {
  display: { file: "SpaceGrotesk_700Bold.ttf", family: "Space Grotesk", weight: 700 },
  displayMedium: { file: "SpaceGrotesk_500Medium.ttf", family: "Space Grotesk", weight: 500 },
  body: { file: "Inter_400Regular.ttf", family: "Inter", weight: 400 },
  bodyStrong: { file: "Inter_600SemiBold.ttf", family: "Inter", weight: 600 },
};

type Loaded = { data: Buffer; family: string; weight: 400 | 500 | 600 | 700; fk: ReturnType<typeof fontkit.create> };
let cache: Record<FontRole, Loaded> | null = null;

export function fontsDir() {
  return path.join(process.cwd(), "assets", "fonts");
}
export function readFont(file: string) {
  return readFileSync(path.join(process.cwd(), "assets", "fonts", file));
}

export function loadFonts(): Record<FontRole, Loaded> {
  if (cache) return cache;
  const out = {} as Record<FontRole, Loaded>;
  for (const [role, spec] of Object.entries(FILES) as [FontRole, (typeof FILES)[FontRole]][]) {
    const data = readFont(spec.file);
    out[role] = { data, family: spec.family, weight: spec.weight, fk: fontkit.create(data) };
  }
  cache = out;
  return out;
}

/** Width of a single line in px, using the exact font file satori renders with. */
export function measure(role: FontRole, text: string, fontSize: number, letterSpacing = 0) {
  const f = loadFonts()[role].fk;
  const w = (f.layout(text).advanceWidth / f.unitsPerEm) * fontSize;
  return w + Math.max(0, text.length - 1) * letterSpacing;
}

export function satoriFonts() {
  const f = loadFonts();
  return (Object.values(f) as Loaded[]).map((x) => ({ name: x.family, data: x.data, weight: x.weight, style: "normal" as const }));
}
