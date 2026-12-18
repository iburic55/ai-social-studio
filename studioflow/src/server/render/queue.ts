import "server-only";
import { promises as fs } from "node:fs";
import type { RenderJob } from "@/lib/types";
import { uid } from "@/lib/util";
import { repo, getBrand } from "../repo";
import { storage } from "../storage";
import { outputKey, outputName, renderCarouselZip, renderMp4 } from "./engine";

/**
 * In-process background queue (one render at a time). The HTTP request returns
 * immediately with a job id; the browser polls GET /api/renders/:id.
 *
 * PRODUCTION / SaaS: move to a dedicated worker (e.g. a queue table in Supabase +
 * a Node worker on a VPS/Fly/Render) — `processJob` is already self-contained.
 */
const g = globalThis as unknown as { __sfQueue?: { ids: string[]; running: boolean } };
const q = (g.__sfQueue ??= { ids: [], running: false });

export async function enqueueRender(contentId: string, quality: RenderJob["quality"], kind: RenderJob["kind"]): Promise<RenderJob> {
  const job: RenderJob = { id: uid("r_"), contentId, status: "queued", progress: 0, quality, kind, createdAt: Date.now() };
  await repo().saveRender(job);
  q.ids.push(job.id);
  void pump();
  return job;
}

async function pump() {
  if (q.running) return;
  q.running = true;
  try {
    while (q.ids.length) {
      const id = q.ids.shift()!;
      await processJob(id).catch((e) => console.error("[render]", e));
    }
  } finally {
    q.running = false;
  }
}

async function processJob(id: string) {
  const job = await repo().getRender(id);
  if (!job) return;
  const content = await repo().getContent(job.contentId);
  const save = (patch: Partial<RenderJob>) => repo().saveRender(Object.assign(job, patch));
  if (!content) return save({ status: "error", error: "Sadržaj više ne postoji.", finishedAt: Date.now() });
  await save({ status: "running", progress: 0.01 });
  const brand = await getBrand();
  let last = 0;
  const onProgress = (p: number) => {
    if (p - last >= 0.04 || p === 1) {
      last = p;
      void repo().saveRender(Object.assign(job, { progress: Math.min(0.99, p) }));
    }
  };
  try {
    if (job.kind === "zip") {
      const buf = await renderCarouselZip(content, brand, onProgress);
      const key = outputKey(content, job.id, "zip");
      await storage().put(key, buf, "application/zip");
      await save({ status: "done", progress: 1, fileKey: key, fileName: outputName(content, "zip"), size: buf.length, finishedAt: Date.now() });
    } else {
      const { file, durationSec } = await renderMp4(content, brand, job.quality, onProgress);
      const buf = await fs.readFile(file);
      await fs.rm(file, { force: true });
      const key = outputKey(content, job.id, "mp4");
      await storage().put(key, buf, "video/mp4");
      await save({ status: "done", progress: 1, fileKey: key, fileName: outputName(content, "mp4"), size: buf.length, durationSec, finishedAt: Date.now() });
    }
    const fresh = await repo().getContent(content.id);
    if (fresh) await repo().saveContent({ ...fresh, lastRenderId: job.id, status: fresh.status === "draft" ? "ready" : fresh.status, updatedAt: Date.now() });
  } catch (e) {
    await save({ status: "error", error: e instanceof Error ? e.message : String(e), finishedAt: Date.now() });
  }
}
