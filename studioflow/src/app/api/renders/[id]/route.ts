import { AppError, route, json } from "@/server/errors";
import type { Params } from "@/server/http";
import { repo } from "@/server/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route<Params<{ id: string }>>(async (_req, { params }) => {
  const job = await repo().getRender((await params).id);
  if (!job) throw new AppError("Izvoz nije pronađen.", 404);
  return json({ job });
});
