import { route } from "@/lib/api";
import { requireAdminSession } from "@/lib/secrets/admin-session";
import { adminSnapshot, serviceHealth } from "@/lib/services/admin";

export const dynamic = "force-dynamic";
export const GET = route(async (ctx, req) => {
  // background polling must not keep an idle session alive
  requireAdminSession(req, false);
  const force = new URL(req.url).searchParams.get("refresh") === "1";
  const [snap, health] = await Promise.all([adminSnapshot(ctx), serviceHealth(force)]);
  return { ...snap, health };
});
