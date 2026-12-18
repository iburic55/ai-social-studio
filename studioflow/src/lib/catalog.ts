import type { Category, ContentType, Format, Style, Transition } from "./types";

export const CATEGORIES: { id: Category; label: string; en: string; hint: string }[] = [
  { id: "family", label: "Obitelj", en: "Family", hint: "Obiteljska i dječja fotografija" },
  { id: "wedding", label: "Vjenčanje", en: "Wedding", hint: "Vjenčanja i zaruke" },
  { id: "portrait", label: "Portreti", en: "Portrait", hint: "Osobni i poslovni portreti" },
  { id: "beauty", label: "Beauty", en: "Beauty", hint: "Beauty i modna fotografija" },
  { id: "product", label: "Proizvodi", en: "Product", hint: "Produktna fotografija" },
  { id: "event", label: "Događaji", en: "Events", hint: "Eventi, krštenja, rođendani" },
  { id: "other", label: "Ostalo", en: "Other", hint: "Sve ostalo" },
];

export const STYLES: { id: Style; label: string; desc: string; swatch: [string, string] }[] = [
  { id: "elegant", label: "Elegant", desc: "Mekani prijelazi, topli tonovi, serifni naslovi", swatch: ["#e9dcc4", "#8a6a3d"] },
  { id: "cinematic", label: "Cinematic", desc: "Filmske trake, sporiji ritam, dubok kontrast", swatch: ["#1d2a33", "#c98a4b"] },
  { id: "emotional", label: "Emotional", desc: "Nježan sjaj, duži kadrovi, osobni tekst", swatch: ["#f2d9cf", "#9c5f55"] },
  { id: "modern", label: "Modern", desc: "Čisti prijelazi, sans tipografija, jasan ritam", swatch: ["#f1f1ef", "#222222"] },
  { id: "minimal", label: "Minimal", desc: "Bijeli okvir, puno zraka, malo teksta", swatch: ["#ffffff", "#9a9a9a"] },
  { id: "dynamic", label: "Dynamic", desc: "Brzi rezovi i zoom, energičan tempo", swatch: ["#f4c95d", "#1b1b1b"] },
  { id: "trendy", label: "Trendy", desc: "Zrnatost, podebljan tekst, Reels estetika", swatch: ["#e8e2ff", "#5b3fd1"] },
];

export const CONTENT_TYPES: { id: ContentType; label: string; desc: string; video: boolean }[] = [
  { id: "reel", label: "Instagram Reel", desc: "Video 10–30 s", video: true },
  { id: "story", label: "Instagram Story", desc: "Vertikalni video do 15 s", video: true },
  { id: "carousel", label: "Instagram carousel", desc: "Do 10 slajdova (PNG)", video: false },
  { id: "promo", label: "Promotivni video", desc: "Ponuda + poziv na rezervaciju", video: true },
  { id: "beforeAfter", label: "Before / After", desc: "Parovi: prije i poslije obrade", video: true },
];

export const FORMATS: { id: Format; w: number; h: number; hint: string }[] = [
  { id: "9:16", w: 9, h: 16, hint: "Reels, Story" },
  { id: "4:5", w: 4, h: 5, hint: "Feed objava" },
  { id: "1:1", w: 1, h: 1, hint: "Kvadrat" },
  { id: "16:9", w: 16, h: 9, hint: "YouTube, web" },
];

export const TRANSITIONS: { id: Transition; label: string }[] = [
  { id: "fade", label: "Pretapanje" },
  { id: "slide", label: "Klizanje" },
  { id: "zoom", label: "Zoom" },
  { id: "wipe", label: "Zavjesa" },
  { id: "cut", label: "Rez" },
];

export const STYLE_DEFAULTS: Record<Style, { duration: number; transition: Transition; font: "serif" | "sans" }> = {
  elegant: { duration: 2.6, transition: "fade", font: "serif" },
  cinematic: { duration: 3.0, transition: "fade", font: "serif" },
  emotional: { duration: 3.2, transition: "fade", font: "serif" },
  modern: { duration: 2.0, transition: "slide", font: "sans" },
  minimal: { duration: 2.4, transition: "fade", font: "sans" },
  dynamic: { duration: 1.2, transition: "zoom", font: "sans" },
  trendy: { duration: 1.6, transition: "cut", font: "sans" },
};

export const catLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? c;
export const typeLabel = (t: ContentType) => CONTENT_TYPES.find((x) => x.id === t)?.label ?? t;
export const styleLabel = (s: Style) => STYLES.find((x) => x.id === s)?.label ?? s;

/** Output pixel size for a format. `long` = the longer side. */
export function formatDims(f: Format, long = 1920) {
  const d = FORMATS.find((x) => x.id === f) ?? FORMATS[0];
  if (d.h >= d.w) return { w: even((long * d.w) / d.h), h: even(long) };
  return { w: even(long), h: even((long * d.h) / d.w) };
}
const even = (n: number) => Math.round(n / 2) * 2;

export const QUALITY_LONG: Record<"720p" | "1080p", number> = { "720p": 1280, "1080p": 1920 };

export const DEFAULT_BRAND = {
  studioName: "Bless Lens Photography",
  tagline: "Happy stories of your big days & small moments",
  website: "bless-lens.biz.hr",
  instagram: "@bless.lens_photography_",
  email: "",
  phone: "",
  city: "Rijeka · Istra · Kvarner",
  voice:
    "Prvo lice, toplo i osobno. Dokumentaristički pristup: vodim pokret, ne poze. Bezvremenske, iskrene emocije. Bez pretjeranih uskličnika i klišeja.",
  colorDark: "#16130f",
  colorAccent: "#b8915a",
  colorLight: "#f7f3ec",
  headingFont: "serif" as const,
  bodyFont: "sans" as const,
  endScreenTitle: "Stvorimo nešto bezvremensko",
  endScreenSubtitle: "Rezervirajte svoj termin",
  ownerName: "Mirela",
};
