import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ProviderError, type TextProvider, type TextRequest, type TextResult } from "./types";

/**
 * Anthropic Claude provider. Uses structured outputs (JSON schema derived from Zod)
 * so every response is validated against the stage's output schema.
 * Server-side only — the API key is read from process.env on the server.
 */
export class AnthropicTextProvider implements TextProvider {
  readonly name = "anthropic" as const;
  readonly mode = "live" as const;
  private client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
    private readonly effort: "low" | "medium" | "high" | "xhigh" | "max" = "high",
  ) {
    // SDK retries 429/5xx/connection errors itself (maxRetries); we add stage-level retries on top.
    this.client = new Anthropic({ apiKey, maxRetries: 2, timeout: 10 * 60 * 1000 });
  }

  async generate<T>(req: TextRequest<T>): Promise<TextResult<T>> {
    try {
      const response = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: req.maxTokens ?? 16000,
        betas: ["server-side-fallback-2026-07-01"],
        // On a safety-classifier decline the API re-runs the request on an appropriate fallback model.
        fallbacks: "default",
        system: req.system,
        messages: [{ role: "user", content: req.user }],
        output_config: { effort: this.effort, format: betaZodOutputFormat(req.schema as never) },
      });
      if (response.stop_reason === "refusal") {
        throw new ProviderError("Model je odbio zahtjev (refusal). Preformuliraj brief ili ulazne podatke.", false, "refusal");
      }
      if (response.stop_reason === "max_tokens") {
        throw new ProviderError("Odgovor je prekinut (max_tokens) — pokušaj ponovno ili smanji opseg.", true, "invalid_output");
      }
      const parsed = response.parsed_output as T | null;
      if (parsed == null) throw new ProviderError("Model nije vratio valjan JSON prema shemi.", true, "invalid_output");
      // Re-validate with the full Zod schema (structured outputs ignore some constraints).
      const check = req.schema.safeParse(parsed);
      if (!check.success) throw new ProviderError(`Odgovor ne prolazi validaciju: ${check.error.issues[0]?.message}`, true, "invalid_output");
      return {
        data: check.data,
        model: response.model,
        servedBy: response.model,
        usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        throw new ProviderError("Anthropic API ključ nije valjan ili nema pristup modelu.", false, "auth");
      }
      if (err instanceof Anthropic.RateLimitError) throw new ProviderError("Anthropic rate limit — pokušaj kasnije.", true, "rate_limit");
      if (err instanceof Anthropic.BadRequestError) throw new ProviderError(`Anthropic odbio zahtjev: ${err.message}`, false, "bad_request");
      if (err instanceof Anthropic.InternalServerError) throw new ProviderError("Anthropic privremena greška poslužitelja.", true, "server");
      if (err instanceof Anthropic.APIConnectionError) throw new ProviderError("Nema veze s Anthropic API-jem.", true, "network");
      if (err instanceof Anthropic.APIError) throw new ProviderError(`Anthropic API greška ${err.status}: ${err.message}`, (err.status ?? 0) >= 500, "unknown");
      throw new ProviderError((err as Error).message ?? "Nepoznata greška", false, "unknown");
    }
  }
}
