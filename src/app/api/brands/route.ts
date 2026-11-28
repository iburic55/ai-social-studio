import { readJson, route } from "@/lib/api";
import { createBrand, listBrands } from "@/lib/services/domain";

export const GET = route(async (ctx) => listBrands(ctx));
export const POST = route(async (ctx, req) => createBrand(ctx, await readJson(req)));
