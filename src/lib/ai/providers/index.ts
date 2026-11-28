import { serverEnv } from "@/lib/util/env";
import { AnthropicTextProvider } from "./anthropic";
import { MockImageProvider, MockTextProvider } from "./mock";
import { OpenAIImageProvider } from "./openai-image";
import type { ImageProvider, TextProvider } from "./types";

export type Providers = { text: TextProvider; image: ImageProvider };

/** Resolve providers from server env. Missing keys → explicit MOCK providers (never silent "fake AI"). */
export function resolveProviders(): Providers {
  const env = serverEnv();
  const text: TextProvider = env.anthropicKey ? new AnthropicTextProvider(env.anthropicKey, env.anthropicModel, env.anthropicEffort) : new MockTextProvider();
  const image: ImageProvider = env.imageProvider === "openai" && env.openaiKey ? new OpenAIImageProvider(env.openaiKey, env.openaiImageModel) : new MockImageProvider();
  return { text, image };
}

export * from "./types";
