import { readJson, route } from "@/lib/api";
import { autofillBrand } from "@/lib/services/brand-autofill";

export const maxDuration = 300;
export const POST = route(async (ctx, req) => autofillBrand(ctx, await readJson(req)));
