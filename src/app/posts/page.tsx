import { requireContext } from "@/lib/context";
import { listCampaigns } from "@/lib/services/domain";
import { loadCampaignBundle } from "@/lib/services/bundle";
import { PageHeader } from "@/components/page";
import { PostsLibrary, type PostCard } from "@/components/posts-library";

export const dynamic = "force-dynamic";

/** Content library: every post (concept) across all campaigns in one place. */
export default async function PostsPage() {
  const ctx = await requireContext();
  const campaigns = await listCampaigns(ctx);
  const cards: PostCard[] = [];
  for (const c of campaigns) {
    const b = await loadCampaignBundle(ctx, c.id);
    const lastExport = b.exports.sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
    for (const k of b.concepts.sort((x, y) => x.order - y.order)) {
      const cap = b.latestCaptions.get(k.id);
      const fmt = c.brief.formats[0] ?? "feed";
      const slides = b.slides.filter((s) => s.conceptId === k.id && s.format === fmt).sort((x, y) => x.order - y.order);
      const story = b.slides.filter((s) => s.conceptId === k.id && s.format === "story").length;
      const checks = b.checks.filter((q) => q.conceptId === k.id);
      cards.push({
        id: k.id,
        campaignId: c.id,
        campaignName: c.name,
        brandName: c.brandName,
        isDemo: c.isDemo,
        order: k.order,
        title: k.title,
        format: k.format,
        funnel: k.funnelStage,
        objective: k.marketingObjective,
        status: k.status,
        origin: cap?.origin ?? k.origin,
        caption: cap?.text ?? "",
        hashtags: cap?.hashtags ?? k.hashtags,
        cover: slides[0] ? { id: slides[0].id, version: slides[0].version } : null,
        slideCount: slides.length,
        storyCount: story,
        fail: checks.filter((q) => q.status === "FAIL").length,
        review: checks.filter((q) => q.status === "HUMAN_REVIEW").length,
        updatedAt: cap?.createdAt ?? k.updatedAt,
        exportId: lastExport?.id ?? null,
      });
    }
  }
  return (
    <div className="ambient min-h-screen">
      <div className="mx-auto max-w-7xl px-5 py-8 lg:px-10 lg:py-10">
        <PageHeader eyebrow="Biblioteka" title="Objave" subtitle="Sve objave iz svih kampanja na jednom mjestu: naslovnica, caption, status i QA. Klikni objavu za uređivanje u Creative Studiju." />
        <PostsLibrary cards={cards} />
      </div>
    </div>
  );
}
