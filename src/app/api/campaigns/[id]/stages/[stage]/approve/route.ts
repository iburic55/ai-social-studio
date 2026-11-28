import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { StageKey } from "@/lib/domain/schemas";
import { approveStage } from "@/lib/ai/orchestrator";

export const POST = route<{ id: string; stage: string }>(async (ctx, req, { id, stage }) => {
  const { reviewer, note } = z.object({ reviewer: z.string().min(1, "Upiši ime odobravatelja"), note: z.string().default("") }).parse(await readJson(req));
  return approveStage(ctx, id, StageKey.parse(stage), reviewer, note);
});
