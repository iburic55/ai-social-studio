import { readJson, route } from "@/lib/api";
import { createProduct } from "@/lib/services/domain";

export const POST = route<{ id: string }>(async (ctx, req, { id }) => createProduct(ctx, id, await readJson(req)));
