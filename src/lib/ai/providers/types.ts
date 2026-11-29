import type { z } from "zod";

export type TextRequest<T> = {
  /** stable id + version of the prompt template, persisted with every run */
  templateId: string;
  templateVersion: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  /** Deterministic fallback used ONLY by the mock provider. Never called by live providers. */
  mock: () => T;
  maxTokens?: number;
};

export type TextResult<T> = { data: T; model: string; usage?: { inputTokens: number; outputTokens: number }; servedBy?: string };

export interface TextProvider {
  readonly name: "anthropic" | "pollinations" | "gemini" | "groq" | "mock";
  readonly model: string;
  readonly mode: "live" | "mock";
  generate<T>(req: TextRequest<T>): Promise<TextResult<T>>;
}

export type ImageRequest = { prompt: string; width: number; height: number; seed: string; palette: { bg: string; accent: string } };
export type ImageResult = {
  data: Buffer;
  mimeType: string;
  width: number;
  height: number;
  model: string;
  revisedPrompt?: string;
  /** set when a live provider had to fall back (e.g. free tier overloaded) — stored honestly with the image */
  mode?: "live" | "mock";
  provider?: string;
  warning?: string;
};

export interface ImageProvider {
  readonly name: "openai" | "pollinations" | "mock";
  readonly model: string;
  readonly mode: "live" | "mock";
  generate(req: ImageRequest): Promise<ImageResult>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly kind: "rate_limit" | "server" | "network" | "auth" | "bad_request" | "refusal" | "invalid_output" | "unknown" = "unknown",
  ) {
    super(message);
  }
}
