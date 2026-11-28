import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { StageKey } from "@/lib/domain/schemas";
import { runStage } from "@/lib/ai/orchestrator";

export const maxDuration = 300;

const Opts = z.object({ conceptId: z.string().optional(), slideId: z.string().optional(), force: z.boolean().optional(), instruction: z.string().max(1000).optional() });

export const POST = route<{ id: string; stage: string }>(async (ctx, req, { id, stage }) => {
  const key = StageKey.parse(stage);
  const body = req.headers.get("content-length") === "0" ? {} : await readJson(req).catch(() => ({}));
  const run = await runStage(ctx, id, key, Opts.parse(body ?? {}));
  const { input: _i, ...rest } = run;
  return rest;
});
