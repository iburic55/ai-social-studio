import { serverEnv } from "@/lib/util/env";
import { AnthropicTextProvider } from "./anthropic";
import { MockImageProvider, MockTextProvider } from "./mock";
import { OpenAICompatTextProvider } from "./openai-compat";
import { OpenAIImageProvider } from "./openai-image";
import { PollinationsImageProvider } from "./pollinations-image";
import { recordUsage } from "@/lib/usage";
import { ProviderError, type ImageProvider, type TextProvider, type TextRequest, type TextResult } from "./types";

function trackText(p: TextProvider): TextProvider {
  return {
    name: p.name,
    model: p.model,
    mode: p.mode,
    async generate(req) {
      const t0 = Date.now();
      try {
        const r = await p.generate(req);
        recordUsage({ provider: p.name, kind: "text", ok: true, ms: Date.now() - t0, model: r.model, tokensIn: r.usage?.inputTokens, tokensOut: r.usage?.outputTokens, template: req.templateId });
        return r;
      } catch (err) {
        recordUsage({ provider: p.name, kind: "text", ok: false, ms: Date.now() - t0, model: p.model, rateLimited: err instanceof ProviderError && err.kind === "rate_limit", error: (err as Error).message, template: req.templateId });
        throw err;
      }
    },
  };
}

function trackImage(p: ImageProvider): ImageProvider {
  return {
    name: p.name,
    model: p.model,
    mode: p.mode,
    async generate(req) {
      const t0 = Date.now();
      try {
        const r = await p.generate(req);
        recordUsage({ provider: p.name, kind: "image", ok: true, ms: Date.now() - t0, model: r.model });
        return r;
      } catch (err) {
        recordUsage({ provider: p.name, kind: "image", ok: false, ms: Date.now() - t0, model: p.model, rateLimited: err instanceof ProviderError && err.kind === "rate_limit", error: (err as Error).message });
        throw err;
      }
    },
  };
}

export type Providers = { text: TextProvider; image: ImageProvider };

/**
 * Fallback chain: try each provider in order; move on when one is overloaded / rate-limited /
 * unreachable (after its own retries). The result records which model actually served it.
 */
class ChainTextProvider implements TextProvider {
  readonly mode = "live" as const;
  constructor(private readonly chain: TextProvider[]) {}
  get name() {
    return this.chain[0].name;
  }
  get model() {
    return this.chain[0].model;
  }
  async generate<T>(req: TextRequest<T>): Promise<TextResult<T>> {
    let last: unknown;
    for (const [i, p] of this.chain.entries()) {
      try {
        const r = await p.generate(req);
        return i === 0 ? r : { ...r, servedBy: `${p.name}:${r.model} (rezerva)`, model: `${p.name}/${r.model}` };
      } catch (err) {
        last = err;
        const pe = err instanceof ProviderError ? err : null;
        // only fail over on capacity / network problems — not on invalid output or refusals
        if (!pe || !["rate_limit", "server", "network", "auth"].includes(pe.kind)) throw err;
      }
    }
    throw last;
  }
}

/** fast = interactive use (assistant, writing helper): prefer the low-latency model first. */
export function resolveTextProvider(opts: { fast?: boolean } = {}): TextProvider {
  const env = serverEnv();
  switch (env.textProvider) {
    case "anthropic":
      return trackText(new AnthropicTextProvider(env.anthropicKey, env.anthropicModel, env.anthropicEffort));
    case "gemini":
      {
        const main = new OpenAICompatTextProvider({ name: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: env.geminiKey, model: env.geminiModel, timeoutMs: 30_000, maxRateLimitWaitMs: 8_000 });
        const lite = new OpenAICompatTextProvider({ name: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: env.geminiKey, model: "gemini-flash-lite-latest", timeoutMs: opts.fast ? 20_000 : 60_000, maxRateLimitWaitMs: 8_000 });
        return new ChainTextProvider([
        ...(opts.fast ? [lite, main] : [main, lite]),
        ...(env.groqKey ? [new OpenAICompatTextProvider({ name: "groq", baseUrl: "https://api.groq.com/openai/v1", apiKey: env.groqKey, model: env.groqModel, timeoutMs: 60_000, maxRateLimitWaitMs: 8_000 })] : []),
        pollinationsText(env),
        ]);
      }
    case "groq":
      return new ChainTextProvider([new OpenAICompatTextProvider({ name: "groq", baseUrl: "https://api.groq.com/openai/v1", apiKey: env.groqKey, model: env.groqModel, timeoutMs: 60_000 }), pollinationsText(env)]);
    case "pollinations":
      return pollinationsText(env);
    default:
      return new MockTextProvider();
  }
}

function pollinationsText(env: ReturnType<typeof serverEnv>) {
  return new OpenAICompatTextProvider({ name: "pollinations", baseUrl: "https://text.pollinations.ai/openai", apiKey: env.pollinationsKey || undefined, model: env.pollinationsModel, timeoutMs: 240_000, maxPromptChars: env.pollinationsKey ? 120_000 : 15_500, minIntervalMs: env.pollinationsKey ? 0 : 46_000 });
}

export function resolveImageProvider(): ImageProvider {
  const env = serverEnv();
  if (env.imageProvider === "openai") return trackImage(new OpenAIImageProvider(env.openaiKey, env.openaiImageModel));
  if (env.imageProvider === "pollinations") return new PollinationsImageProvider(env.pollinationsImageModel, env.pollinationsKey);
  return new MockImageProvider();
}

/** Resolve providers from server env. TEXT_PROVIDER/IMAGE_PROVIDER=auto picks the best available (free tier when no keys). */
export function resolveProviders(): Providers {
  return { text: resolveTextProvider(), image: resolveImageProvider() };
}

export * from "./types";
export { ProviderError };
