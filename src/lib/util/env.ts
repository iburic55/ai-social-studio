import "server-only";

/** Centralised, server-only configuration. Never import from client components. */
export function serverEnv() {
  const e = process.env;
  const imageProvider = (e.IMAGE_PROVIDER || "mock").toLowerCase();
  return {
    anthropicKey: e.ANTHROPIC_API_KEY || "",
    anthropicModel: e.ANTHROPIC_MODEL || "claude-opus-5-5",
    anthropicEffort: (e.ANTHROPIC_EFFORT || "high") as "low" | "medium" | "high" | "xhigh" | "max",
    imageProvider: imageProvider === "openai" ? "openai" : "mock",
    openaiKey: e.OPENAI_API_KEY || "",
    openaiImageModel: e.OPENAI_IMAGE_MODEL || "gpt-image-1",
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

export type ProviderStatus = {
  text: { provider: "anthropic" | "mock"; model: string; live: boolean };
  image: { provider: "openai" | "mock"; model: string; live: boolean; misconfigured: boolean };
  data: { backend: "local" | "supabase"; ready: boolean };
};

export function providerStatus(): ProviderStatus {
  const env = serverEnv();
  const textLive = Boolean(env.anthropicKey);
  const imgWantsOpenai = env.imageProvider === "openai";
  const imgLive = imgWantsOpenai && Boolean(env.openaiKey);
  return {
    text: { provider: textLive ? "anthropic" : "mock", model: textLive ? env.anthropicModel : "deterministic-templates-v1", live: textLive },
    image: {
      provider: imgLive ? "openai" : "mock",
      model: imgLive ? env.openaiImageModel : "procedural-backdrop-v1",
      live: imgLive,
      misconfigured: imgWantsOpenai && !env.openaiKey,
    },
    data: {
      backend: env.dataBackend,
      ready: env.dataBackend === "local" || Boolean(env.supabaseUrl && env.supabaseAnonKey),
    },
  };
}
