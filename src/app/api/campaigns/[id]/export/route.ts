import { fileResponse, route } from "@/lib/api";
import { captionsDoc, pdfReport, projectJson, promptsDoc, qaReportDoc, campaignZip } from "@/lib/export/build";
import { slideRenderer } from "@/lib/ai/stages/quality";
import { evaluateGate } from "@/lib/qa/gate";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { AppError } from "@/lib/util/errors";
import { newId, nowIso } from "@/lib/util/ids";

export const maxDuration = 300;

const KINDS = { zip: "application/zip", pdf: "application/pdf", json: "application/json", captions: "text/markdown; charset=utf-8", prompts: "text/markdown; charset=utf-8", qa: "text/markdown; charset=utf-8" } as const;

export const GET = route<{ id: string }>(async (ctx, req, { id }) => {
  const kind = new URL(req.url).searchParams.get("kind") as keyof typeof KINDS | null;
  if (!kind || !(kind in KINDS)) throw new AppError("Nepoznata vrsta izvoza", 400);
  const b = await loadCampaignBundle(ctx, id);
  const gate = evaluateGate(b.campaign, b.concepts, b.checks, b.approvals);
  const render = slideRenderer({ ctx, bundle: b });
  const png = async (s: Parameters<typeof render>[0]) => (await render(s)).png;
  const base = b.campaign.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase().replace(/^-|-$/g, "");
  let data: Buffer;
  let ext: string;
  switch (kind) {
    case "zip": data = await campaignZip(b, gate, png); ext = "zip"; break;
    case "pdf": data = await pdfReport(b, gate, png); ext = "pdf"; break;
    case "json": data = Buffer.from(projectJson(b, gate)); ext = "json"; break;
    case "captions": data = Buffer.from(captionsDoc(b)); ext = "captions.md"; break;
    case "prompts": data = Buffer.from(promptsDoc(b)); ext = "prompts.md"; break;
    default: data = Buffer.from(qaReportDoc(b, gate)); ext = "qa-report.md";
  }
  const fileName = `${base}.${ext}`;
  await ctx.repo.insert("exports", { id: newId(), campaignId: id, kind: kind === "qa" ? "json" : kind, fileName, sizeBytes: data.length, createdBy: ctx.user.name || ctx.user.email, createdAt: nowIso() });
  return fileResponse(data, KINDS[kind], fileName, true);
});
