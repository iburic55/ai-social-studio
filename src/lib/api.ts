import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getContext, type AppContext } from "@/lib/context";
import { AppError } from "@/lib/util/errors";

export type RouteParams<T extends Record<string, string>> = { params: Promise<T> };

/** Wrap a route handler: resolves the request context and maps errors to JSON responses. */
export function route<P extends Record<string, string>>(fn: (ctx: AppContext, req: Request, params: P) => Promise<unknown>) {
  return async (req: Request, info: RouteParams<P>) => {
    try {
      const ctx = await getContext();
      const params = (await info?.params) ?? ({} as P);
      const result = await fn(ctx, req, params);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof ZodError) {
    return NextResponse.json({ error: err.issues.map((i) => `${i.path.join(".") || "polje"}: ${i.message}`).join("; "), code: "validation_error", issues: err.issues }, { status: 422 });
  }
  if (err instanceof AppError) return NextResponse.json({ error: err.message, code: err.code, details: err.details }, { status: err.status });
  console.error("[api] unexpected error", err);
  return NextResponse.json({ error: "Neočekivana greška na poslužitelju.", code: "internal" }, { status: 500 });
}

export async function readJson(req: Request) {
  try {
    return await req.json();
  } catch {
    throw new AppError("Tijelo zahtjeva mora biti JSON", 400);
  }
}

export function fileResponse(data: Buffer, contentType: string, fileName?: string, download = false) {
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": contentType,
      "content-length": String(data.length),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      ...(fileName ? { "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(fileName)}` } : {}),
    },
  });
}
