import { z } from "zod";
import { route, json } from "@/server/errors";
import { body } from "@/server/http";
import { repo, getBrand } from "@/server/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Boja mora biti u formatu #RRGGBB");
const Put = z.object({
  studioName: z.string().trim().min(1).max(80),
  tagline: z.string().max(160),
  website: z.string().max(120),
  instagram: z.string().max(80),
  email: z.string().max(120),
  phone: z.string().max(40),
  city: z.string().max(120),
  voice: z.string().max(1000),
  colorDark: hex,
  colorAccent: hex,
  colorLight: hex,
  headingFont: z.enum(["serif", "sans"]),
  bodyFont: z.enum(["serif", "sans"]),
  endScreenTitle: z.string().max(80),
  endScreenSubtitle: z.string().max(120),
  ownerName: z.string().max(60),
});

export const GET = route(async () => json({ brand: await getBrand() }));

export const PUT = route(async (req) => {
  const current = await getBrand();
  const brand = { ...current, ...Put.parse(await body(req)) };
  await repo().saveBrand(brand);
  return json({ brand });
});
