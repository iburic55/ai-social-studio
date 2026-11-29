import { errorResponse } from "@/lib/api";
import { getContext } from "@/lib/context";
import { buildIcs, listCalendarPosts } from "@/lib/services/calendar";

export const dynamic = "force-dynamic";

/** iCalendar (.ics) export of every scheduled post — import into Google / Outlook / Apple Calendar. */
export async function GET(req: Request) {
  try {
    const ctx = await getContext();
    const posts = await listCalendarPosts(ctx);
    const ics = buildIcs(posts, new URL(req.url).origin);
    return new Response(ics, {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "content-disposition": "attachment; filename=\"instagram-objave.ics\"",
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
