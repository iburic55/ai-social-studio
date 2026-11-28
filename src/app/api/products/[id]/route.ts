import { readJson, route } from "@/lib/api";
import { deleteProduct, updateProduct } from "@/lib/services/domain";

export const PATCH = route<{ id: string }>(async (ctx, req, { id }) => updateProduct(ctx, id, await readJson(req)));
export const DELETE = route<{ id: string }>(async (ctx, _req, { id }) => deleteProduct(ctx, id));
