import sharp from "sharp";
import { renderBackdropPng } from "@/lib/render/backdrop";
import { hordeGenerate } from "./aihorde-image";
import { recordUsage } from "@/lib/usage";
import { ProviderError, type ImageProvider, type ImageRequest, type ImageResult } from "./types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let nextSlot = 0;

/**
 * FREE image provider: Pollinations (Flux), no API key needed on the anonymous tier.
 * Used only for backgrounds/scenes — packaging is always composited from the official
 * packshot as a separate layer, never generated.
 *
 * - The anonymous tier may stamp a small "pollinations.ai" mark bottom-right, so we request
 *   ~8 % extra height and crop the bottom strip away.
 * - The free "Classic API" is regularly overloaded (500/503 "retry after N s"): we pace
 *   requests, retry, and if it stays down we fall back to the local procedural backdrop and
 *   label that image honestly as mode "mock" (the stage reports how many fell back).
 */
export class PollinationsImageProvider implements ImageProvider {
  readonly name = "pollinations" as const;
  readonly mode = "live" as const;
  constructor(
    readonly model: string = "flux",
    private readonly apiKey: string = "",
    private readonly attempts = 2,
    private readonly useHorde = true,
  ) {}

  private async once(req: ImageRequest): Promise<ImageResult> {
    const width = Math.min(req.width, 1024);
    const height = Math.round((req.height / req.width) * width);
    const extra = Math.round(height * 0.08);
    const seed = [...req.seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 1_000_000;
    const prompt = req.prompt.replace(/\s+/g, " ").trim().slice(0, 800);
    const params = new URLSearchParams({ width: String(width), height: String(height + extra), seed: String(seed), model: this.model, nologo: "true" });
    if (this.apiKey) params.set("token", this.apiKey);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${params}`;
    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(180_000), headers: { accept: "image/*" } });
    } catch (err) {
      throw new ProviderError(`Nema veze s Pollinations API-jem: ${(err as Error).message}`, true, "network");
    }
    if (!res.ok) {
      const text = (await res.text().catch(() => "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 200);
      const limited = res.status === 429 || res.status === 503 || res.status === 402;
      throw new ProviderError(`Pollinations ${res.status}: ${text}`, limited || res.status >= 500, limited ? "rate_limit" : res.status >= 500 ? "server" : "bad_request");
    }
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) throw new ProviderError(`Pollinations nije vratio sliku (${type || "nepoznat tip"}).`, true, "invalid_output");
    const raw = Buffer.from(await res.arrayBuffer());
    try {
      const meta = await sharp(raw).metadata();
      const w = meta.width ?? width;
      const h = meta.height ?? height + extra;
      const keep = Math.max(1, Math.round(h * (height / (height + extra))));
      const data = await sharp(raw).extract({ left: 0, top: 0, width: w, height: keep }).png().toBuffer();
      return { data, mimeType: "image/png", width: w, height: keep, model: `pollinations-${this.model}` };
    } catch (err) {
      throw new ProviderError(`Neispravna slika s Pollinationsa: ${(err as Error).message}`, true, "invalid_output");
    }
  }

  async generate(req: ImageRequest): Promise<ImageResult> {
    let last: unknown;
    for (let i = 0; i < this.attempts; i++) {
      const wait = nextSlot - Date.now();
      if (wait > 0) await sleep(wait);
      nextSlot = Date.now() + (this.apiKey ? 0 : 16_000);
      const t0 = Date.now();
      try {
        const r = await this.once(req);
        recordUsage({ provider: "pollinations", kind: "image", ok: true, ms: Date.now() - t0, model: r.model, status: 200 });
        return r;
      } catch (err) {
        last = err;
        recordUsage({ provider: "pollinations", kind: "image", ok: false, ms: Date.now() - t0, model: `pollinations-${this.model}`, rateLimited: err instanceof ProviderError && err.kind === "rate_limit", error: (err as Error).message });
        if (!(err instanceof ProviderError) || !err.retryable) break;
        const m = /retry after (\d+)\s*s/i.exec(err.message);
        nextSlot = Math.max(nextSlot, Date.now() + (m ? Number(m[1]) + 3 : 12 + i * 8) * 1000);
      }
    }
    // Pollinations overloaded → second free network (AI Horde, anonymous).
    if (this.useHorde) {
      const t0 = Date.now();
      try {
        const r = await hordeGenerate(req);
        recordUsage({ provider: "aihorde", kind: "image", ok: true, ms: Date.now() - t0, model: r.model, fallback: true });
        return r;
      } catch (err) {
        last = err;
        recordUsage({ provider: "aihorde", kind: "image", ok: false, ms: Date.now() - t0, fallback: true, error: (err as Error).message });
      }
    }
    // Free tiers unavailable → honest local fallback instead of failing the whole stage.
    const reason = last instanceof Error ? last.message.slice(0, 120) : "nepoznata greška";
    const data = renderBackdropPng({ seed: req.seed + req.prompt, width: req.width, height: req.height, bg: req.palette.bg, accent: req.palette.accent });
    recordUsage({ provider: "mock", kind: "image", ok: true, ms: 0, model: "procedural-backdrop-v1", fallback: true, error: reason });
    return { data, mimeType: "image/png", width: req.width, height: req.height, model: "procedural-backdrop-v1", mode: "mock", provider: "mock", warning: `Besplatni servisi za slike nedostupni (${reason}) — proceduralna pozadina.` };
  }
}
