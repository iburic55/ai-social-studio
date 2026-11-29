import { route } from "@/lib/api";
import { listBrands, listCampaigns } from "@/lib/services/domain";

export const dynamic = "force-dynamic";

/** Small search index for the global Ctrl+K palette (filtered client-side; local data is small). */
export const GET = route(async (ctx) => {
  const [brands, campaigns] = await Promise.all([listBrands(ctx), listCampaigns(ctx)]);
  const posts = [];
  for (const c of campaigns) {
    const concepts = await ctx.repo.list("content_concepts", { campaignId: c.id });
    const caps = await ctx.repo.list("captions", { campaignId: c.id });
    for (const k of concepts) {
      const cap = caps.filter((x) => x.conceptId === k.id).sort((a, b) => b.version - a.version)[0];
      posts.push({ id: k.id, campaignId: c.id, title: k.title, sub: `${c.name} · objava ${k.order + 1}`, text: `${cap?.text ?? ""} ${(cap?.hashtags ?? k.hashtags).join(" ")}`.slice(0, 600) });
    }
  }
  return {
    brands: brands.map((b) => ({ id: b.id, title: b.name, sub: [b.instagramHandle, b.website].filter(Boolean).join(" · ") })),
    campaigns: campaigns.map((c) => ({ id: c.id, title: c.name, sub: `${c.brandName} · ${new Date(c.updatedAt).toLocaleDateString("hr-HR")}` })),
    posts,
  };
});
