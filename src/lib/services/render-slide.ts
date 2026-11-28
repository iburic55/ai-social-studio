import "server-only";
import type { AppContext } from "@/lib/context";
import type { Brand, BrandAsset, Campaign, CarouselSlide, GeneratedImage } from "@/lib/domain/schemas";
import { renderBackgroundOnly, renderSlide, type RenderInput } from "@/lib/render/render";

export const DEMO_LABEL = "Demo · nije odobreno od brenda";

export async function buildRenderInput(
  ctx: AppContext,
  args: { slide: CarouselSlide; brand: Brand; campaign: Campaign; assets: BrandAsset[]; images: GeneratedImage[]; total: number },
): Promise<RenderInput> {
  const { slide, brand, assets, images } = args;
  const pack = slide.productAssetId ? assets.find((a) => a.id === slide.productAssetId) : null;
  const logo = assets.find((a) => a.kind === "logo" && a.official) ?? null;
  const bg = slide.backgroundImageId ? images.find((i) => i.id === slide.backgroundImageId) : null;
  const usesBackground = slide.layout !== "product" && slide.layout !== "checklist";
  const load = async (key: string) => {
    try {
      return await ctx.storage.get(key);
    } catch {
      return null;
    }
  };
  const [packData, logoData, bgData] = await Promise.all([
    pack ? load(pack.storagePath) : null,
    logo ? load(logo.storagePath) : null,
    bg && usesBackground ? load(bg.storagePath) : null,
  ]);
  return {
    format: slide.format,
    content: slide,
    brandName: brand.name.replace(/\s+(Hrvatska|Croatia|HR)$/i, ""),
    handle: brand.instagramHandle,
    palette: brand.palette,
    index: slide.order,
    total: args.total,
    packshot: pack && packData ? { id: pack.id, data: packData, mimeType: pack.mimeType } : null,
    logo: logo && logoData ? { id: logo.id, data: logoData, mimeType: logo.mimeType } : null,
    background: bgData ? { data: bgData, mimeType: bg!.mimeType } : null,
    demoLabel: args.campaign.isDemo ? DEMO_LABEL : undefined,
  };
}

export async function renderSlideFull(ctx: AppContext, args: Parameters<typeof buildRenderInput>[1]) {
  const input = await buildRenderInput(ctx, args);
  const full = await renderSlide(input);
  const bgOnly = await renderBackgroundOnly(input);
  return { png: full.png, bgPng: bgOnly.png, layout: full.layout, width: full.width, height: full.height };
}
