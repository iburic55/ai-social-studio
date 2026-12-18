import "server-only";
import type { Category, Project } from "@/lib/types";
import { uid } from "@/lib/util";
import { repo, getBrand } from "../repo";
import { ingest } from "../media";
import { planContent } from "../ai/plan";
import { DEMO_SETS, paintScene } from "./paint";

const SETS: { name: string; category: Category; set: keyof typeof DEMO_SETS; notes: string; reel?: boolean }[] = [
  { name: "Demo · Obiteljsko fotografiranje na polju", category: "family", set: "family", notes: "Zlatni sat, obitelj s dvoje djece. (Demonstracijske ilustracije, ne stvarni klijenti.)", reel: true },
  { name: "Demo · Vjenčanje u kapelici", category: "wedding", set: "wedding", notes: "Demonstracijske ilustracije." },
];

/** Create demo projects with procedurally painted photos (stored like real uploads). */
export async function seedDemo(which: "family" | "all" = "all") {
  const created: Project[] = [];
  const brand = await getBrand();
  for (const s of which === "family" ? SETS.slice(0, 1) : SETS) {
    const project: Project = { id: uid("p_"), name: s.name, category: s.category, notes: s.notes, mediaOrder: [], createdAt: Date.now(), updatedAt: Date.now() };
    await repo().saveProject(project);
    const scenes = DEMO_SETS[s.set];
    for (let i = 0; i < scenes.length; i++) {
      const canvas = paintScene(scenes[i], i + 1 + project.id.length * 7);
      const buf = await canvas.encode("jpeg", 90);
      const m = await ingest(project.id, `demo-${s.set}-${String(i + 1).padStart(2, "0")}.jpg`, buf, { demo: true });
      if (i % 4 === 1) m.favorite = true;
      await repo().saveMedia(m);
      project.mediaOrder.push(m.id);
    }
    project.updatedAt = Date.now();
    await repo().saveProject(project);
    if (s.reel) {
      const media = (await repo().listMedia(project.id)).filter((m) => project.mediaOrder.slice(0, 8).includes(m.id));
      media.sort((a, b) => project.mediaOrder.indexOf(a.id) - project.mediaOrder.indexOf(b.id));
      await repo().saveContent(planContent({ project, media, type: "reel", style: "elegant", format: "9:16", brand }));
    }
    created.push(project);
  }
  return created;
}
