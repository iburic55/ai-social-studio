import { requireContext } from "@/lib/context";
import { listCalendarPosts } from "@/lib/services/calendar";
import { PageHeader } from "@/components/page";
import { ContentCalendar } from "@/components/content-calendar";
import { FeatureOff } from "@/components/feature-off";
import { loadFeatures } from "@/lib/services/feature-settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kalendar" };

export default async function CalendarPage() {
  if (!(await loadFeatures()).calendar) return <FeatureOff k="calendar" />;
  const ctx = await requireContext();
  const posts = await listCalendarPosts(ctx);
  return (
    <div className="ambient min-h-screen">
      <div className="mx-auto max-w-7xl px-5 py-8 lg:px-10 lg:py-10">
        <PageHeader eyebrow="Planiranje" title="Kalendar objava" subtitle="Povuci objave na dane, predloži raspored i izvezi .ics s podsjetnikom." />
        <ContentCalendar initial={posts} />
      </div>
    </div>
  );
}
