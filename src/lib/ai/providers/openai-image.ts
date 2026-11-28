import { ProviderError, type ImageProvider, type ImageRequest, type ImageResult } from "./types";

/**
 * OpenAI Images API adapter (gpt-image-1 by default). Used only for
 * backgrounds/scenes — product packaging is always composited from the
 * official packshot as a separate layer, never generated.
 */
export class OpenAIImageProvider implements ImageProvider {
  readonly name = "openai" as const;
  readonly mode = "live" as const;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
  ) {}

  private size(w: number, h: number) {
    const r = w / h;
    if (r > 1.2) return { size: "1536x1024", width: 1536, height: 1024 };
    if (r < 0.83) return { size: "1024x1536", width: 1024, height: 1536 };
    return { size: "1024x1024", width: 1024, height: 1024 };
  }

  async generate(req: ImageRequest): Promise<ImageResult> {
    const s = this.size(req.width, req.height);
    let res: Response;
    try {
      res = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({ model: this.model, prompt: req.prompt, size: s.size, n: 1, quality: "high" }),
        signal: AbortSignal.timeout(180_000),
      });
    } catch (err) {
      throw new ProviderError(`Nema veze s OpenAI Images API-jem: ${(err as Error).message}`, true, "network");
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const retryable = res.status === 429 || res.status >= 500;
      const kind = res.status === 401 || res.status === 403 ? "auth" : res.status === 429 ? "rate_limit" : res.status >= 500 ? "server" : "bad_request";
      throw new ProviderError(`OpenAI Images API ${res.status}: ${text.slice(0, 300)}`, retryable, kind);
    }
    const json = (await res.json()) as { data?: { b64_json?: string; revised_prompt?: string }[] };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new ProviderError("OpenAI nije vratio sliku.", true, "invalid_output");
    return { data: Buffer.from(b64, "base64"), mimeType: "image/png", width: s.width, height: s.height, model: this.model, revisedPrompt: json.data?.[0]?.revised_prompt };
  }
}
