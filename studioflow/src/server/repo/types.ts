import type { Brand, Content, Media, Project, RenderJob } from "@/lib/types";

/** Metadata persistence. Local JSON file by default, Supabase Postgres when configured. */
export interface Repo {
  listProjects(): Promise<Project[]>;
  getProject(id: string): Promise<Project | null>;
  saveProject(p: Project): Promise<void>;
  deleteProject(id: string): Promise<void>;

  listMedia(projectId?: string): Promise<Media[]>;
  getMedia(id: string): Promise<Media | null>;
  saveMedia(m: Media): Promise<void>;
  deleteMedia(id: string): Promise<void>;

  listContents(projectId?: string): Promise<Content[]>;
  getContent(id: string): Promise<Content | null>;
  saveContent(c: Content): Promise<void>;
  deleteContent(id: string): Promise<void>;

  listRenders(contentId?: string): Promise<RenderJob[]>;
  getRender(id: string): Promise<RenderJob | null>;
  saveRender(r: RenderJob): Promise<void>;

  getBrand(): Promise<Brand | null>;
  saveBrand(b: Brand): Promise<void>;
}
