import { notFound } from "next/navigation";
import { requireContext } from "@/lib/context";
import { workspaceView } from "@/lib/services/workspace";
import { AppError } from "@/lib/util/errors";
import { Workspace } from "@/components/workspace/workspace";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  try {
    const view = await workspaceView(ctx, id);
    return <Workspace id={id} initial={JSON.parse(JSON.stringify(view))} />;
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
}
