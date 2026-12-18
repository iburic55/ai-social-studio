import { route, json } from "@/server/errors";
import { body } from "@/server/http";
import { seedDemo } from "@/server/demo/seed";

export const runtime = "nodejs";
export const maxDuration = 120;

export const POST = route(async (req) => {
  const { which } = await body<{ which?: "family" | "all" }>(req).catch(() => ({ which: "all" as const }));
  const projects = await seedDemo(which === "family" ? "family" : "all");
  return json({ projects });
});
