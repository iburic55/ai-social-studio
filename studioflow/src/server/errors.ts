import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wrap a route handler: AppError/Zod → JSON error with status, everything else → 500. */
export function route<C>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: "Neispravni podaci: " + e.issues.map((i) => i.path.join(".") + " " + i.message).join("; ") }, { status: 400 });
      console.error("[studioflow]", e);
      return NextResponse.json({ error: "Neočekivana greška na serveru. Pokušajte ponovno." }, { status: 500 });
    }
  };
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
