import type { Brand, Content, Project, RenderJob } from "./types";

export interface Overview {
  projects: Project[];
  contents: Content[];
  renders: RenderJob[];
  brand: Brand;
  counts: Record<string, { photos: number; videos: number }>;
  thumbs: Record<string, string>;
}

export const STATUS_LABEL: Record<Content["status"], string> = { draft: "Skica", ready: "Spremno", scheduled: "Zakazano", published: "Objavljeno" };
export const STATUS_TONE: Record<Content["status"], "neutral" | "gold" | "dark" | "success"> = { draft: "neutral", ready: "gold", scheduled: "dark", published: "success" };
