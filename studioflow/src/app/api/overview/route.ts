import { route, json } from "@/server/errors";
import { repo, getBrand } from "@/server/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Everything the dashboard, archive and planner need in one call. */
export const GET = route(async () => {
  const [projects, media, contents, renders, brand] = await Promise.all([repo().listProjects(), repo().listMedia(), repo().listContents(), repo().listRenders(), getBrand()]);
  const counts: Record<string, { photos: number; videos: number }> = {};
  for (const m of media) {
    const c = (counts[m.projectId] ??= { photos: 0, videos: 0 });
    if (m.kind === "photo") c.photos++;
    if (m.kind === "video") c.videos++;
  }
  const thumbs: Record<string, string> = {};
  for (const p of projects) {
    const first = p.mediaOrder.find((id) => media.find((m) => m.id === id && m.keys.thumb));
    if (first) thumbs[p.id] = first;
  }
  return json({ projects, contents, renders, brand, counts, thumbs });
});
