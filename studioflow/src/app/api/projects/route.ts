import { z } from "zod";
import { route, json } from "@/server/errors";
import { body } from "@/server/http";
import { repo } from "@/server/repo";
import { uid } from "@/lib/util";
import type { Project } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Create = z.object({
  name: z.string().trim().min(1, "Naziv je obavezan").max(120),
  category: z.enum(["family", "wedding", "portrait", "beauty", "product", "event", "other"]),
  client: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const GET = route(async () => json({ projects: await repo().listProjects() }));

export const POST = route(async (req) => {
  const input = Create.parse(await body(req));
  const project: Project = { id: uid("p_"), ...input, mediaOrder: [], createdAt: Date.now(), updatedAt: Date.now() };
  await repo().saveProject(project);
  return json({ project }, 201);
});
