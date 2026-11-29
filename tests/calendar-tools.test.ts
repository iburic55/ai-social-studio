import { describe, expect, it } from "vitest";
import { normalizeTags } from "@/lib/services/caption-tools";
import { buildIcs, type CalendarPost } from "@/lib/services/calendar";

const post = (over: Partial<CalendarPost> = {}): CalendarPost => ({
  id: "k1",
  campaignId: "c1",
  campaignName: "Kampanja, test",
  brandName: "Brend",
  order: 0,
  title: "Proteini; bez kompliciranja",
  format: "carousel",
  funnel: "awareness",
  status: "draft",
  caption: "Prvi red\nDrugi red s čćžšđ i emojijem 💪 koji je dovoljno dugačak da se redak mora presaviti prema RFC 5545 pravilima.",
  hashtags: ["#GymBeam", "#proteini"],
  cover: null,
  scheduledAt: "2026-12-01T17:30:00.000Z",
  ...over,
});

describe("hashtag normalisation", () => {
  it("adds #, strips spaces/punctuation, dedupes case-insensitively and caps the count", () => {
    expect(normalizeTags(["protein", "#Protein", "##whey shake", "fit-ness!", "a", "#Čokolada"])).toEqual(["#protein", "#wheyshake", "#fitness", "#Čokolada"]);
    expect(normalizeTags(Array.from({ length: 30 }, (_, i) => `tag${i}`), 5)).toHaveLength(5);
  });
});

describe("iCalendar export", () => {
  it("exports only scheduled posts with escaped text, UTC times, an alarm and folded lines", () => {
    const ics = buildIcs([post(), post({ id: "k2", scheduledAt: null })], "http://localhost:3000");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("UID:k1@ai-social-studio");
    expect(ics).toContain("DTSTART:20261201T173000Z");
    expect(ics).toContain("DTEND:20261201T180000Z");
    expect(ics).toContain("SUMMARY:📸 Brend: Proteini\\; bez kompliciranja");
    expect(ics).toContain("Kampanja\\, test");
    expect(ics).toContain("TRIGGER:-PT30M");
    expect(ics).toContain("URL:http://localhost:3000/campaigns/c1");
    // every physical line ≤ 75 octets; continuation lines start with a space
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    expect(ics).toMatch(/\r\n [^\r\n]/);
  });
});
