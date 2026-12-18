import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Brand, Content, Media, Project, RenderJob } from "@/lib/types";
import type { Repo } from "./types";

interface Db {
  projects: Record<string, Project>;
  media: Record<string, Media>;
  contents: Record<string, Content>;
  renders: Record<string, RenderJob>;
  brand: Brand | null;
}

const empty = (): Db => ({ projects: {}, media: {}, contents: {}, renders: {}, brand: null });
const byNewest = <T extends { createdAt: number }>(a: T, b: T) => b.createdAt - a.createdAt;

/** Single-file JSON database for local / single-studio use. Writes are serialized and atomic. */
export class LocalRepo implements Repo {
  private db: Db | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private file: string;
  constructor(dir: string) {
    this.file = path.join(dir, "studioflow-db.json");
  }

  private async load(): Promise<Db> {
    if (this.db) return this.db;
    try {
      this.db = { ...empty(), ...JSON.parse(await fs.readFile(this.file, "utf8")) };
    } catch {
      this.db = empty();
    }
    // a server restart interrupts any running render
    for (const r of Object.values(this.db!.renders))
      if (r.status === "queued" || r.status === "running") Object.assign(r, { status: "error", error: "Server je ponovno pokrenut tijekom izvoza. Pokrenite export ponovno." });
    return this.db!;
  }

  private write<T>(fn: (db: Db) => T): Promise<T> {
    const next = this.chain.then(async () => {
      const db = await this.load();
      const out = fn(db);
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const tmp = this.file + ".tmp";
      await fs.writeFile(tmp, JSON.stringify(db));
      await fs.rename(tmp, this.file);
      return out;
    });
    this.chain = next.catch(() => undefined);
    return next;
  }

  async listProjects() {
    return Object.values((await this.load()).projects).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async getProject(id: string) {
    return (await this.load()).projects[id] ?? null;
  }
  saveProject(p: Project) {
    return this.write((db) => void (db.projects[p.id] = p));
  }
  deleteProject(id: string) {
    return this.write((db) => void delete db.projects[id]);
  }

  async listMedia(projectId?: string) {
    return Object.values((await this.load()).media)
      .filter((m) => !projectId || m.projectId === projectId)
      .sort(byNewest);
  }
  async getMedia(id: string) {
    return (await this.load()).media[id] ?? null;
  }
  saveMedia(m: Media) {
    return this.write((db) => void (db.media[m.id] = m));
  }
  deleteMedia(id: string) {
    return this.write((db) => void delete db.media[id]);
  }

  async listContents(projectId?: string) {
    return Object.values((await this.load()).contents)
      .filter((c) => !projectId || c.projectId === projectId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async getContent(id: string) {
    return (await this.load()).contents[id] ?? null;
  }
  saveContent(c: Content) {
    return this.write((db) => void (db.contents[c.id] = c));
  }
  deleteContent(id: string) {
    return this.write((db) => void delete db.contents[id]);
  }

  async listRenders(contentId?: string) {
    return Object.values((await this.load()).renders)
      .filter((r) => !contentId || r.contentId === contentId)
      .sort(byNewest);
  }
  async getRender(id: string) {
    return (await this.load()).renders[id] ?? null;
  }
  saveRender(r: RenderJob) {
    return this.write((db) => void (db.renders[r.id] = r));
  }

  async getBrand() {
    return (await this.load()).brand;
  }
  saveBrand(b: Brand) {
    return this.write((db) => void (db.brand = b));
  }
}
