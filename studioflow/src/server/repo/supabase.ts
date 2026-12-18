import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Brand, Content, Media, Project, RenderJob } from "@/lib/types";
import { AppError } from "../errors";
import type { Repo } from "./types";

/**
 * Supabase (Postgres) repository. Schema: supabase/migrations/0001_studioflow.sql.
 * Every row is scoped by studio_id (multi-tenant SaaS ready). Uses the service-role
 * key on the server only — never expose it to the browser.
 */
export class SupabaseRepo implements Repo {
  private db: SupabaseClient;
  constructor(
    url: string,
    key: string,
    private studio: string,
  ) {
    this.db = createClient(url, key, { auth: { persistSession: false } });
  }

  private async rows<T>(table: string, filter?: [string, string], order = "created_at"): Promise<T[]> {
    let q = this.db.from(table).select("data").eq("studio_id", this.studio);
    if (filter) q = q.eq(filter[0], filter[1]);
    const { data, error } = await q.order(order, { ascending: false });
    if (error) throw new AppError("Baza: " + error.message, 502);
    return (data ?? []).map((r) => r.data as T);
  }
  private async one<T>(table: string, id: string): Promise<T | null> {
    const { data, error } = await this.db.from(table).select("data").eq("studio_id", this.studio).eq("id", id).maybeSingle();
    if (error) throw new AppError("Baza: " + error.message, 502);
    return (data?.data as T) ?? null;
  }
  private async upsert(table: string, row: Record<string, unknown>) {
    const { error } = await this.db.from(table).upsert({ studio_id: this.studio, ...row });
    if (error) throw new AppError("Baza: " + error.message, 502);
  }
  private async del(table: string, id: string) {
    const { error } = await this.db.from(table).delete().eq("studio_id", this.studio).eq("id", id);
    if (error) throw new AppError("Baza: " + error.message, 502);
  }
  private ts = (n: number) => new Date(n).toISOString();

  listProjects() {
    return this.rows<Project>("sf_projects", undefined, "updated_at");
  }
  getProject(id: string) {
    return this.one<Project>("sf_projects", id);
  }
  saveProject(p: Project) {
    return this.upsert("sf_projects", { id: p.id, name: p.name, category: p.category, created_at: this.ts(p.createdAt), updated_at: this.ts(p.updatedAt), data: p });
  }
  deleteProject(id: string) {
    return this.del("sf_projects", id);
  }

  listMedia(projectId?: string) {
    return this.rows<Media>("sf_media", projectId ? ["project_id", projectId] : undefined);
  }
  getMedia(id: string) {
    return this.one<Media>("sf_media", id);
  }
  saveMedia(m: Media) {
    return this.upsert("sf_media", { id: m.id, project_id: m.projectId, kind: m.kind, original_key: m.keys.original, created_at: this.ts(m.createdAt), data: m });
  }
  deleteMedia(id: string) {
    return this.del("sf_media", id);
  }

  listContents(projectId?: string) {
    return this.rows<Content>("sf_contents", projectId ? ["project_id", projectId] : undefined, "updated_at");
  }
  getContent(id: string) {
    return this.one<Content>("sf_contents", id);
  }
  saveContent(c: Content) {
    return this.upsert("sf_contents", {
      id: c.id,
      project_id: c.projectId,
      type: c.type,
      status: c.status,
      scheduled_at: c.scheduledAt ? this.ts(c.scheduledAt) : null,
      created_at: this.ts(c.createdAt),
      updated_at: this.ts(c.updatedAt),
      data: c,
    });
  }
  deleteContent(id: string) {
    return this.del("sf_contents", id);
  }

  listRenders(contentId?: string) {
    return this.rows<RenderJob>("sf_renders", contentId ? ["content_id", contentId] : undefined);
  }
  getRender(id: string) {
    return this.one<RenderJob>("sf_renders", id);
  }
  saveRender(r: RenderJob) {
    return this.upsert("sf_renders", { id: r.id, content_id: r.contentId, status: r.status, created_at: this.ts(r.createdAt), data: r });
  }

  async getBrand() {
    const { data, error } = await this.db.from("sf_brands").select("data").eq("studio_id", this.studio).maybeSingle();
    if (error) throw new AppError("Baza: " + error.message, 502);
    return (data?.data as Brand) ?? null;
  }
  async saveBrand(b: Brand) {
    const { error } = await this.db.from("sf_brands").upsert({ studio_id: this.studio, data: b, updated_at: new Date().toISOString() });
    if (error) throw new AppError("Baza: " + error.message, 502);
  }
}
