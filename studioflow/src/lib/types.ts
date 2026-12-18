export type Category = "family" | "wedding" | "portrait" | "beauty" | "product" | "event" | "other";
export type Style = "elegant" | "cinematic" | "emotional" | "modern" | "minimal" | "dynamic" | "trendy";
export type ContentType = "reel" | "story" | "carousel" | "promo" | "beforeAfter";
export type Format = "9:16" | "4:5" | "1:1" | "16:9";
export type Transition = "fade" | "slide" | "zoom" | "wipe" | "cut";
export type Lang = "hr" | "en";
export type ContentStatus = "draft" | "ready" | "scheduled" | "published";
export type MediaKind = "photo" | "video" | "audio";

export interface PhotoScore {
  sharpness: number; // 0–100
  exposure: number; // 0–100
  total: number; // 0–100
}

/** Uploaded file. The original is stored untouched; renders only read the derived `work` copy. */
export interface Media {
  id: string;
  projectId: string;
  kind: MediaKind;
  name: string;
  mime: string;
  size: number;
  width: number;
  height: number;
  durationSec?: number;
  favorite: boolean;
  demo?: boolean;
  score?: PhotoScore;
  keys: { original: string; work?: string; thumb?: string; preview?: string };
  hasAudio?: boolean;
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  category: Category;
  client?: string;
  notes?: string;
  mediaOrder: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Clip {
  id: string;
  mediaId: string;
  duration: number; // seconds on the timeline
  /** Video clips only: where in the source video this clip starts (seconds). */
  trimStart?: number;
  /** Video clips only: include the clip's own sound (mixed with the music). */
  audio?: boolean;
}

export interface TextLayer {
  id: string;
  text: string;
  start: number; // seconds
  end: number;
  position: "top" | "center" | "bottom";
  size: "sm" | "md" | "lg";
  font: "serif" | "sans";
}

export interface CaptionSet {
  lang: Lang;
  title: string;
  body: string;
  hashtags: string[];
  cta: string;
  story: string;
  source: "openai" | "demo";
}

export interface Content {
  id: string;
  projectId: string;
  title: string;
  type: ContentType;
  style: Style;
  format: Format;
  clips: Clip[];
  transition: Transition;
  textLayers: TextLayer[];
  showLogo: boolean;
  logoPosition: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  endScreen: boolean;
  audioMediaId?: string | null;
  coverMediaId?: string;
  coverText?: string;
  captions: Partial<Record<Lang, CaptionSet>>;
  status: ContentStatus;
  scheduledAt?: number;
  lastRenderId?: string;
  createdAt: number;
  updatedAt: number;
}

export type RenderStatus = "queued" | "running" | "done" | "error";

export interface RenderJob {
  id: string;
  contentId: string;
  status: RenderStatus;
  progress: number; // 0..1
  quality: "720p" | "1080p";
  kind: "mp4" | "zip";
  error?: string;
  fileKey?: string;
  fileName?: string;
  size?: number;
  durationSec?: number;
  createdAt: number;
  finishedAt?: number;
}

export interface Brand {
  studioName: string;
  tagline: string;
  website: string;
  instagram: string;
  email: string;
  phone: string;
  city: string;
  voice: string; // tone-of-voice notes for AI captions
  logoKey?: string; // stored logo (PNG with transparency recommended)
  logoVersion?: number;
  colorDark: string;
  colorAccent: string;
  colorLight: string;
  headingFont: "serif" | "sans";
  bodyFont: "serif" | "sans";
  endScreenTitle: string;
  endScreenSubtitle: string;
  ownerName: string;
}

export interface SystemInfo {
  ai: "openai" | "demo";
  aiModel?: string;
  storage: "local" | "supabase";
  ffmpeg: boolean;
  ffmpegPath?: string;
  limits: { photoMB: number; videoMB: number; audioMB: number; perProject: number };
}
