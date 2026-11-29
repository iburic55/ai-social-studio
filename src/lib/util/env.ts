import "server-only";
import { getVaultSecret } from "@/lib/secrets/vault";

export type TextProviderName = "anthropic" | "gemini" | "groq" | "pollinations" | "mock";
export type ImageProviderName = "openai" | "pollinations" | "mock";

/** Centralised, server-only configuration. Never import from client components. */
export function serverEnv() {
  const e = process.env;
  const isTest = e.NODE_ENV === "test" || Boolean(e.VITEST);
  const anthropicKey = e.ANTHROPIC_API_KEY || getVaultSecret("ANTHROPIC_API_KEY");
  const geminiKey = e.GEMINI_API_KEY || getVaultSecret("GEMINI_API_KEY");
  const groqKey = e.GROQ_API_KEY || getVaultSecret("GROQ_API_KEY");
  const openaiKey = e.OPENAI_API_KEY || getVaultSecret("OPENAI_API_KEY");

  // TEXT_PROVIDER: auto (default) | anthropic | gemini | groq | pollinations | mock
  // auto → first configured paid/free key, otherwise the free no-key Pollinations tier.
  const wantText = (e.TEXT_PROVIDER || (isTest ? "mock" : "auto")).toLowerCase();
  let textProvider: TextProviderName;
  if (wantText === "auto") textProvider = anthropicKey ? "anthropic" : geminiKey ? "gemini" : groqKey ? "groq" : "pollinations";
  else if (wantText === "anthropic") textProvider = anthropicKey ? "anthropic" : "mock";
  else if (wantText === "gemini") textProvider = geminiKey ? "gemini" : "mock";
  else if (wantText === "groq") textProvider = groqKey ? "groq" : "mock";
  else if (wantText === "pollinations") textProvider = "pollinations";
  else textProvider = "mock";

  // IMAGE_PROVIDER: auto (default) | openai | pollinations | mock
  const wantImage = (e.IMAGE_PROVIDER || (isTest ? "mock" : "auto")).toLowerCase();
  let imageProvider: ImageProviderName;
  if (wantImage === "auto") imageProvider = openaiKey ? "openai" : "pollinations";
  else if (wantImage === "openai") imageProvider = openaiKey ? "openai" : "mock";
  else if (wantImage === "pollinations") imageProvider = "pollinations";
  else imageProvider = "mock";

  return {
    textProvider,
    textMisconfigured: wantText !== "auto" && wantText !== "mock" && textProvider === "mock",
    anthropicKey,
    anthropicModel: e.ANTHROPIC_MODEL || "claude-opus-5-5",
    anthropicEffort: (e.ANTHROPIC_EFFORT || "high") as "low" | "medium" | "high" | "xhigh" | "max",
    geminiKey,
    geminiModel: e.GEMINI_MODEL || "gemini-flash-latest",
    groqKey,
    groqModel: e.GROQ_MODEL || "openai/gpt-oss-120b",
    pollinationsModel: e.POLLINATIONS_TEXT_MODEL || "openai",
    pollinationsKey: e.POLLINATIONS_API_KEY || getVaultSecret("POLLINATIONS_API_KEY"),
    imageProvider,
    imageMisconfigured: wantImage === "openai" && !openaiKey,
    openaiKey,
    openaiImageModel: e.OPENAI_IMAGE_MODEL || "gpt-image-1",
    pollinationsImageModel: e.POLLINATIONS_IMAGE_MODEL || "flux",
    dataBackend: (e.DATA_BACKEND || "local") === "supabase" ? "supabase" : "local",
    dataDir: e.DATA_DIR || "./data",
    supabaseUrl: e.NEXT_PUBLIC_SUPABASE_URL || "",
    supabaseAnonKey: e.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
    supabaseBucket: e.SUPABASE_STORAGE_BUCKET || "brand-assets",
    fetchUserAgent: e.SOURCE_FETCH_USER_AGENT || "AISocialStudio/2.0 (+research bot)",
    fetchTimeoutMs: Number(e.SOURCE_FETCH_TIMEOUT_MS || 15000),
    /** TEST ONLY: allow fetching localhost fixtures. Never enable in production. */
    allowPrivateFetch: e.NODE_ENV !== "production" && e.SOURCE_FETCH_ALLOW_PRIVATE === "1",
  } as const;
}

export const TEXT_LABEL: Record<TextProviderName, string> = {
  anthropic: "Anthropic Claude",
  gemini: "Google Gemini (besplatno)",
  groq: "Groq (besplatno)",
  pollinations: "Pollinations (besplatno, bez ključa)",
  mock: "Mock (bez AI-ja)",
};
export const IMAGE_LABEL: Record<ImageProviderName, string> = {
  openai: "OpenAI Images",
  pollinations: "Pollinations Flux (besplatno)",
  mock: "Proceduralno (bez AI-ja)",
};

export type ProviderStatus = {
  text: { provider: TextProviderName; label: string; model: string; live: boolean; free: boolean; misconfigured: boolean };
  image: { provider: ImageProviderName; label: string; model: string; live: boolean; free: boolean; misconfigured: boolean };
  data: { backend: "local" | "supabase"; ready: boolean };
};

export function providerStatus(): ProviderStatus {
  const env = serverEnv();
  const textModel = {
    anthropic: env.anthropicModel,
    gemini: env.geminiModel,
    groq: env.groqModel,
    pollinations: env.pollinationsModel,
    mock: "deterministic-templates-v1",
  }[env.textProvider];
  const imageModel = { openai: env.openaiImageModel, pollinations: `pollinations-${env.pollinationsImageModel}`, mock: "procedural-backdrop-v1" }[env.imageProvider];
  return {
    text: {
      provider: env.textProvider,
      label: TEXT_LABEL[env.textProvider],
      model: textModel,
      live: env.textProvider !== "mock",
      free: env.textProvider === "gemini" || env.textProvider === "groq" || env.textProvider === "pollinations",
      misconfigured: env.textMisconfigured,
    },
    image: {
      provider: env.imageProvider,
      label: IMAGE_LABEL[env.imageProvider],
      model: imageModel,
      live: env.imageProvider !== "mock",
      free: env.imageProvider === "pollinations",
      misconfigured: env.imageMisconfigured,
    },
    data: {
      backend: env.dataBackend,
      ready: env.dataBackend === "local" || Boolean(env.supabaseUrl && env.supabaseAnonKey),
    },
  };
}
