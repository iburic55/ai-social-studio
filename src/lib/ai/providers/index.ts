import { serverEnv } from "@/lib/util/env";
import { AnthropicTextProvider } from "./anthropic";
import { MockImageProvider, MockTextProvider } from "./mock";
import { OpenAICompatTextProvider } from "./openai-compat";
import { OpenAIImageProvider } from "./openai-image";
import { PollinationsImageProvider } from "./pollinations-image";
import type { ImageProvider, TextProvider } from "./types";

export type Providers = { text: TextProvider; image: ImageProvider };

export function resolveTextProvider(): TextProvider {
  const env = serverEnv();
  switch (env.textProvider) {
    case "anthropic":
      return new AnthropicTextProvider(env.anthropicKey, env.anthropicModel, env.anthropicEffort);
    case "gemini":
      return new OpenAICompatTextProvider({ name: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: env.geminiKey, model: env.geminiModel });
    case "groq":
      return new OpenAICompatTextProvider({ name: "groq", baseUrl: "https://api.groq.com/openai/v1", apiKey: env.groqKey, model: env.groqModel });
    case "pollinations":
      return new OpenAICompatTextProvider({ name: "pollinations", baseUrl: "https://text.pollinations.ai/openai", apiKey: env.pollinationsKey || undefined, model: env.pollinationsModel, timeoutMs: 240_000, maxPromptChars: env.pollinationsKey ? 120_000 : 15_500, minIntervalMs: env.pollinationsKey ? 0 : 46_000 });
    default:
      return new MockTextProvider();
  }
}

export function resolveImageProvider(): ImageProvider {
  const env = serverEnv();
  if (env.imageProvider === "openai") return new OpenAIImageProvider(env.openaiKey, env.openaiImageModel);
  if (env.imageProvider === "pollinations") return new PollinationsImageProvider(env.pollinationsImageModel, env.pollinationsKey);
  return new MockImageProvider();
}

/** Resolve providers from server env. TEXT_PROVIDER/IMAGE_PROVIDER=auto picks the best available (free tier when no keys). */
export function resolveProviders(): Providers {
  return { text: resolveTextProvider(), image: resolveImageProvider() };
}

export * from "./types";
