import "server-only";
import { AppError } from "./errors";

/** Serve a buffer with HTTP Range support (Safari/iOS needs it for <video>). */
export function sendFile(req: Request, buf: Buffer, type: string, opts: { download?: string; cache?: string } = {}) {
  const headers: Record<string, string> = {
    "content-type": type,
    "accept-ranges": "bytes",
    "cache-control": opts.cache ?? "private, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
  };
  if (opts.download) headers["content-disposition"] = `attachment; filename="${opts.download.replace(/"/g, "")}"`;
  const range = req.headers.get("range");
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m) {
    const size = buf.length;
    let start = m[1] ? Number(m[1]) : size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(new Uint8Array(buf.subarray(start, end + 1)), { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  return new Response(new Uint8Array(buf), { headers: { ...headers, "content-length": String(buf.length) } });
}

export async function body<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new AppError("Neispravan JSON zahtjev.");
  }
}

export type Params<T> = { params: Promise<T> };
