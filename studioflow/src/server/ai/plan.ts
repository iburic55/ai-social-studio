import "server-only";
import type { Brand, Content, ContentType, Format, Media, Project, Style, TextLayer } from "@/lib/types";
import { STYLE_DEFAULTS, typeLabel } from "@/lib/catalog";
import { buildTimeline } from "@/lib/render/frame";
import { uid } from "@/lib/util";

/**
 * "AI" reel planner — deterministic heuristics, no API call:
 *  - strongest photo (sharpness + exposure score) opens the reel as the hook,
 *  - the rest keep the photographer's chosen order (it carries the story),
 *  - durations/transitions follow the style, total length fits Instagram,
 *  - opening title + closing call-to-action text layers.
 *
 * FUTURE: an LLM/vision step can re-rank for emotion & story, and suggest overlay text.
 */
const OPENERS: Record<Project["category"], string[]> = {
  family: ["Male stvari, velike uspomene", "Obitelj je najljepša priča", "Trenuci koje želite zadržati"],
  wedding: ["Dan koji ćete pamtiti zauvijek", "Vaša ljubavna priča", "Zauvijek počinje danas"],
  portrait: ["Iskreno. Prirodno. Vi.", "Portret koji priča priču", "Pokret, ne poza"],
  beauty: ["Svjetlo koje laska", "Beauty session", "Detalji čine razliku"],
  product: ["Proizvod u najboljem svjetlu", "Detalji prodaju", "Fotografija koja prodaje"],
  event: ["Atmosfera koja se pamti", "Trenuci s događaja", "Slavimo zajedno"],
  other: ["Priče kroz objektiv", "Novi projekt u studiju", "Iza kadra"],
};

export function planContent(input: {
  project: Project;
  media: Media[]; // in the user's selected order
  type: ContentType;
  style: Style;
  format: Format;
  brand: Brand;
  title?: string;
}): Content {
  const { project, type, style, format, brand } = input;
  const defaults = STYLE_DEFAULTS[style];
  let media = input.media.filter((m) => m.kind !== "audio" && m.keys.work);
  const max = type === "carousel" ? 10 : type === "story" ? 8 : 20;

  if (type !== "beforeAfter" && media.length > 2) {
    // hook: best scored (favourites get a bonus) goes first
    const rank = (m: Media) => (m.score?.total ?? 50) + (m.favorite ? 15 : 0);
    const best = media.reduce((a, b) => (rank(b) > rank(a) ? b : a));
    media = [best, ...media.filter((m) => m !== best)];
  }
  media = media.slice(0, type === "beforeAfter" ? Math.floor(Math.min(media.length, 12) / 2) * 2 : max);

  // keep reels between ~7 s and ~30 s (stories ≤ 15 s)
  let duration = defaults.duration;
  const cap = type === "story" ? 14 : 28;
  if (media.length * duration > cap) duration = Math.max(1, cap / media.length);
  if (type === "beforeAfter") duration = Math.max(duration, 2.4);

  // video clips: play a natural stretch of the footage (≥ 3 s, ≤ 6 s, never past its end)
  const clipFor = (m: Media) => {
    if (m.kind !== "video") return { id: uid("c_"), mediaId: m.id, duration: Math.round(duration * 10) / 10 };
    const src = Math.max(0.6, (m.durationSec ?? duration) - 0.05);
    const d = Math.min(src, Math.max(duration, type === "story" ? 2.5 : 3.5), 6);
    const trimStart = src - d > 1.2 ? 0.4 : 0; // skip the usual shaky first moment when there is room
    return { id: uid("c_"), mediaId: m.id, duration: Math.round(d * 10) / 10, trimStart, audio: m.hasAudio !== false };
  };
  const clips = media.map(clipFor);
  const content: Content = {
    id: uid("ct_"),
    projectId: project.id,
    title: input.title?.trim() || `${project.name} · ${typeLabel(type)}`,
    type,
    style,
    format,
    clips,
    transition: type === "beforeAfter" ? "wipe" : defaults.transition,
    textLayers: [],
    showLogo: true,
    logoPosition: "bottom-right",
    endScreen: true,
    audioMediaId: null,
    coverMediaId: media[0]?.id,
    coverText: "",
    captions: {},
    status: "draft",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const tl = buildTimeline(content);
  const font = defaults.font;
  const openers = OPENERS[project.category] ?? OPENERS.other;
  const opener = openers[Math.abs(hash(project.id)) % openers.length];
  const layers: TextLayer[] = [];
  if (type === "beforeAfter") {
    tl.segments.forEach((s, i) => layers.push({ id: uid("t_"), text: i % 2 === 0 ? "Prije" : "Poslije", start: s.start, end: s.end - 0.1, position: "top", size: "md", font: "sans" }));
  } else if (clips.length) {
    const first = tl.segments[0];
    layers.push({ id: uid("t_"), text: opener, start: 0.3, end: Math.min(first.end + (tl.segments[1] ? 0.4 : 0), first.start + 3.2), position: "center", size: "lg", font });
    if (type === "promo") {
      const mid = tl.segments[Math.floor(tl.segments.length / 2)];
      layers.push({ id: uid("t_"), text: "Slobodni termini ovog mjeseca", start: mid.start, end: mid.end, position: "bottom", size: "md", font: "sans" });
    }
    if (tl.segments.length > 2) {
      const last = tl.segments[tl.segments.length - 1];
      layers.push({ id: uid("t_"), text: type === "promo" ? "Rezervirajte termin · link u biu" : brand.city ? brand.city : "Link u biu", start: last.start + 0.2, end: last.end, position: "bottom", size: "sm", font: "sans" });
    }
  }
  content.textLayers = layers;
  content.coverText = opener;
  return content;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
