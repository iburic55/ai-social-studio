import sharp from "sharp";
import { ProviderError, type ImageProvider, type ImageRequest, type ImageResult } from "./types";

/**
 * FREE image provider: Pollinations (Flux), no API key needed on the anonymous tier.
 * Used only for backgrounds/scenes — packaging is always composited from the official
 * packshot as a separate layer, never generated.
 *
 * The anonymous tier may stamp a small "pollinations.ai" mark in the bottom-right corner,
 * so we request ~8 % extra height and crop the bottom strip away.
 */
export class PollinationsImageProvider implements ImageProvider {
  readonly name = "pollinations" as const;
  readonly mode = "live" as const;
  constructor(
    readonly model: string = "flux",
    private readonly apiKey: string = "",
  ) {}

  async generate(req: ImageRequest): Promise<ImageResult> {
    const width = Math.min(req.width, 1024);
    const height = Math.round((req.height / req.width) * width);
    const extra = Math.round(height * 0.08);
    const seed = [...req.seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 1_000_000;
    const params = new URLSearchParams({ width: String(width), height: String(height + extra), seed: String(seed), model: this.model, nologo: "true", enhance: "false", safe: "true" });
    if (this.apiKey) params.set("token", this.apiKey);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(req.prompt.slice(0, 1500))}?${params}`;
    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(180_000), headers: { accept: "image/*" } });
    } catch (err) {
      throw new ProviderError(`Nema veze s Pollinations API-jem: ${(err as Error).message}`, true, "network");
    }
    if (!res.ok) {
      const text = (await res.text().catch(() => "")).slice(0, 200);
      throw new ProviderError(`Pollinations ${res.status}: ${text}`, res.status === 429 || res.status >= 500, res.status === 429 ? "rate_limit" : res.status >= 500 ? "server" : "bad_request");
    }
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) throw new ProviderError(`Pollinations nije vratio sliku (${type || "nepoznat tip"}).`, true, "invalid_output");
    const raw = Buffer.from(await res.arrayBuffer());
    try {
      const img = sharp(raw);
      const meta = await img.metadata();
      const w = meta.width ?? width;
      const h = meta.height ?? height + extra;
      const keep = Math.max(1, Math.round(h * (height / (height + extra))));
      const data = await sharp(raw).extract({ left: 0, top: 0, width: w, height: keep }).png().toBuffer();
      return { data, mimeType: "image/png", width: w, height: keep, model: `pollinations-${this.model}` };
    } catch (err) {
      throw new ProviderError(`Neispravna slika s Pollinationsa: ${(err as Error).message}`, true, "invalid_output");
    }
  }
}
