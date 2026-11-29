import { route } from "@/lib/api";
import { adminSnapshot, serviceHealth } from "@/lib/services/admin";

export const dynamic = "force-dynamic";
export const GET = route(async (ctx, req) => {
  const force = new URL(req.url).searchParams.get("refresh") === "1";
  const [snap, health] = await Promise.all([adminSnapshot(ctx), serviceHealth(force)]);
  return { ...snap, health };
});
