// End-to-end smoke test against a running server: upload → generate → captions → MP4 export.
// Usage: node scripts/smoke.mjs [baseUrl] [photo files...]
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
const base = process.argv[2] ?? "http://localhost:3100";
const files = process.argv.slice(3);
const api = async (path, init) => {
  const r = await fetch(base + path, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} → ${r.status} ${j.error ?? ""}`);
  return j;
};
const post = (path, body) => api(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const { project } = await post("/api/projects", { name: "Smoke test " + new Date().toISOString(), category: "family" });
console.log("project", project.id);
let ids = [];
let audioId = null;
if (files.length) {
  for (const f of files) {
    const fd = new FormData();
    fd.append("file", new Blob([await readFile(f)]), basename(f));
    const { media } = await api(`/api/projects/${project.id}/media`, { method: "POST", body: fd });
    console.log(" uploaded", media.name, media.kind, `${media.width}x${media.height}`, "score", media.score?.total);
    if (media.kind !== "audio") ids.push(media.id);
    else audioId ??= media.id;
  }
} else {
  const { projects } = await post("/api/demo", { which: "family" });
  const p = await api(`/api/projects/${projects[0].id}`);
  ids = p.media.slice(0, 7).map((m) => m.id);
  project.id = projects[0].id;
}
const { content } = await post("/api/contents", { projectId: project.id, mediaIds: ids, type: "reel", style: process.env.STYLE ?? "elegant", format: process.env.FORMAT ?? "9:16" });
console.log("content", content.id, content.clips.length, "clips", content.textLayers.map((t) => t.text));
if (audioId) {
  await api(`/api/contents/${content.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ audioMediaId: audioId }) });
  console.log("music", audioId);
}
const { caption } = await post(`/api/contents/${content.id}/captions`, { lang: "hr" });
console.log("caption", caption.source, caption.title, caption.hashtags.length, "hashtags");
const t0 = Date.now();
let { job } = await post("/api/renders", { contentId: content.id, quality: process.env.QUALITY ?? "1080p" });
while (job.status === "queued" || job.status === "running") {
  await new Promise((r) => setTimeout(r, 1500));
  job = (await api(`/api/renders/${job.id}`)).job;
  process.stdout.write(`\r render ${job.status} ${Math.round(job.progress * 100)}%   `);
}
console.log(`\nrender ${job.status} in ${((Date.now() - t0) / 1000).toFixed(1)}s`, job.error ?? "", job.size ? (job.size / 1e6).toFixed(1) + " MB" : "");
if (job.status !== "done") process.exit(1);
const out = process.env.OUT ?? "smoke.mp4";
await writeFile(out, Buffer.from(await (await fetch(`${base}/api/renders/${job.id}/file?dl`)).arrayBuffer()));
console.log("saved", out);
