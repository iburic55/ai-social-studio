import "server-only";
import { z } from "zod";
import type { AppContext } from "@/lib/context";
import { AppError } from "@/lib/util/errors";
import { loadCampaignBundle } from "./bundle";
import { listCampaigns } from "./domain";

export type CalendarPost = {
  id: string;
  campaignId: string;
  campaignName: string;
  brandName: string;
  order: number;
  title: string;
  format: string;
  funnel: string;
  status: string;
  caption: string;
  hashtags: string[];
  cover: { id: string; version: number } | null;
  scheduledAt: string | null;
};

/** Every post across the user's campaigns, with its planned publish time. */
export async function listCalendarPosts(ctx: AppContext): Promise<CalendarPost[]> {
  const out: CalendarPost[] = [];
  for (const c of await listCampaigns(ctx)) {
    const b = await loadCampaignBundle(ctx, c.id);
    const fmt = c.brief.formats[0] ?? "feed";
    for (const k of [...b.concepts].sort((x, y) => x.order - y.order)) {
      if (k.status === "rejected") continue;
      const cap = b.latestCaptions.get(k.id);
      const cover = b.slides.filter((s) => s.conceptId === k.id && s.format === fmt).sort((x, y) => x.order - y.order)[0];
      out.push({
        id: k.id,
        campaignId: c.id,
        campaignName: c.name,
        brandName: c.brandName,
        order: k.order,
        title: k.title,
        format: k.format,
        funnel: k.funnelStage,
        status: k.status,
        caption: cap?.text ?? "",
        hashtags: cap?.hashtags ?? k.hashtags,
        cover: cover ? { id: cover.id, version: cover.version } : null,
        scheduledAt: k.scheduledAt ?? null,
      });
    }
  }
  return out;
}

/** Planning only — does not change content, approvals or stage status. */
export async function scheduleConcept(ctx: AppContext, conceptId: string, raw: unknown) {
  const { scheduledAt } = z.object({ scheduledAt: z.string().datetime({ offset: true }).nullable() }).parse(raw);
  const concept = await ctx.repo.get("content_concepts", conceptId);
  if (!concept) throw new AppError("Objava nije pronađena", 404);
  await loadCampaignBundle(ctx, concept.campaignId); // ownership check
  const iso = scheduledAt ? new Date(scheduledAt).toISOString() : null;
  await ctx.repo.update("content_concepts", conceptId, { scheduledAt: iso });
  return { id: conceptId, scheduledAt: iso };
}

/* ───────── iCalendar export (RFC 5545) ───────── */

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** Lines longer than 75 octets are folded (continuation starts with a space). */
function fold(line: string) {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, "utf8") > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = "";
    }
    cur += ch;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

export function buildIcs(posts: CalendarPost[], origin: string) {
  const now = icsDate(new Date());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AI Social Studio//Content calendar//HR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Instagram objave"];
  for (const p of posts.filter((x) => x.scheduledAt)) {
    const start = new Date(p.scheduledAt!);
    const end = new Date(start.getTime() + 30 * 60_000);
    const body = [p.caption, p.hashtags.join(" ")].filter(Boolean).join("\n\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${p.id}@ai-social-studio`,
      `DTSTAMP:${now}`,
      `DTSTART:${icsDate(start)}`,
      `DTEND:${icsDate(end)}`,
      `SUMMARY:${icsText(`📸 ${p.brandName}: ${p.title}`)}`,
      `DESCRIPTION:${icsText(`${p.campaignName} · objava ${p.order + 1}\n\n${body}`)}`,
      `URL:${origin}/campaigns/${p.campaignId}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:-PT30M",
      `DESCRIPTION:${icsText(`Objavi: ${p.title}`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
