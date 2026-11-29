import { z } from "zod";
import { pickLimitHeaders, recordUsage } from "@/lib/usage";
import { ProviderError, type TextProvider, type TextRequest, type TextResult } from "./types";

/**
 * Text provider for any OpenAI-compatible chat-completions endpoint.
 * Used for the FREE options:
 *  - Pollinations (no key, anonymous tier): https://text.pollinations.ai/openai
 *  - Google Gemini (free API key from aistudio.google.com): OpenAI-compatible endpoint
 *  - Groq (free API key from console.groq.com)
 *
 * These endpoints don't all support strict JSON-schema structured outputs, so the Zod
 * schema is converted to JSON Schema and given to the model, the reply is parsed and
 * validated with the same Zod schema, and one automatic repair round is attempted.
 */
export type CompatConfig = {
  name: "pollinations" | "gemini" | "groq";
  baseUrl: string;
  apiKey?: string;
  model: string;
  /** some free endpoints reject response_format — allow turning it off */
  jsonMode?: boolean;
  timeoutMs?: number;
  /** total prompt character budget (Pollinations free tier: 16 000 incl. all messages) */
  maxPromptChars?: number;
  /** minimum gap between requests (Pollinations anonymous tier: 1 reply / 45 s per IP) */
  minIntervalMs?: number;
  /** In a fallback chain: give up on a rate limit instead of waiting longer than this (next provider takes over). */
  maxRateLimitWaitMs?: number;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** process-wide request gate per provider, so parallel stages respect free-tier pacing */
const gates = new Map<string, { next: number; chain: Promise<void> }>();
async function paced(key: string, gapMs: number) {
  if (!gapMs) return;
  const g = gates.get(key) ?? { next: 0, chain: Promise.resolve() };
  gates.set(key, g);
  const turn = g.chain.then(async () => {
    const wait = g.next - Date.now();
    if (wait > 0) await sleep(wait);
    g.next = Date.now() + gapMs;
  });
  g.chain = turn.catch(() => undefined);
  await turn;
}

/** provider+model → time until which it is known to be out of quota (daily/minute limit hit) */
const cooldown = new Map<string, number>();

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

/** Best-effort repair of almost-valid model JSON: trailing commas, unclosed strings/brackets (truncated output). */
export function repairJson(src: string): string {
  let out = "";
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (const ch of src) {
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      else if (ch === "\n") out = out.slice(0, -1) + "\\n";
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") stack.push(ch === "{" ? "}" : "]");
    else if (ch === "}" || ch === "]") {
      if (stack[stack.length - 1] !== ch) continue; // stray closer
      stack.pop();
    }
    out += ch;
  }
  if (inStr) out += '"';
  // drop a dangling key or comma at the cut point, then close what is open
  out = out.replace(/,\s*"[^"]*"\s*:?\s*$/, "").replace(/[,:]\s*$/, "");
  while (stack.length) out += stack.pop();
  return out.replace(/,\s*([}\]])/g, "$1");
}

export function extractJson(text: string): unknown {
  const t = text.trim();
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)(```|$)/i);
  const body = fenced ? fenced[1] : t;
  const start = body.indexOf("{");
  if (start < 0) throw new Error("Odgovor ne sadrži JSON objekt");
  const end = body.lastIndexOf("}");
  const candidates = [body, end > start ? body.slice(start, end + 1) : "", body.slice(start)].filter(Boolean);
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      /* try next */
    }
  }
  try {
    return JSON.parse(repairJson(body.slice(start)));
  } catch (e) {
    throw new Error(`Neispravan JSON (${(e as Error).message.slice(0, 80)})`);
  }
}

type JS = { type?: string | string[]; properties?: Record<string, JS>; required?: string[]; items?: JS; enum?: unknown[]; const?: unknown; anyOf?: JS[]; oneOf?: JS[]; minItems?: number; maxItems?: number; minLength?: number; pattern?: string; default?: unknown };

/** Compact TypeScript-like rendering of a JSON schema — ~5× shorter than raw JSON Schema (free tiers cap prompt size). */
export function compactSchema(js: JS, depth = 0): string {
  if (depth > 8) return "any";
  if (js.enum) return js.enum.map((v) => JSON.stringify(v)).join("|");
  if (js.const !== undefined) return JSON.stringify(js.const);
  const alts = js.anyOf ?? js.oneOf;
  if (alts) return alts.map((a) => compactSchema(a, depth + 1)).filter((x, i, arr) => arr.indexOf(x) === i).join("|");
  const type = Array.isArray(js.type) ? js.type.filter((t) => t !== "null")[0] : js.type;
  if (type === "object" || js.properties) {
    const req = new Set(js.required ?? []);
    const props = Object.entries(js.properties ?? {}).map(([k, v]) => `${k}${req.has(k) && v.default === undefined ? "" : "?"}:${compactSchema(v, depth + 1)}`);
    return `{${props.join(",")}}`;
  }
  if (type === "array") {
    const lim = js.minItems || js.maxItems ? `/*${js.minItems ?? 0}-${js.maxItems ?? "n"}*/` : "";
    return `${compactSchema(js.items ?? {}, depth + 1)}[]${lim}`;
  }
  if (type === "string") return js.pattern === "^#[0-9a-fA-F]{6}$" ? "hex" : js.minLength ? "string(nonempty)" : "string";
  if (type === "integer" || type === "number") return "number";
  if (type === "boolean") return "boolean";
  return "any";
}

export function schemaForPrompt(schema: z.ZodType): string {
  try {
    return compactSchema(z.toJSONSchema(schema, { unrepresentable: "any", io: "input" }) as JS);
  } catch {
    return "(shema nije dostupna — vrati JSON objekt s traženim poljima)";
  }
}

/** Keep head and tail of an over-long prompt (instructions are usually at both ends). */
export function fitText(text: string, max: number) {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.7);
  const tail = max - head - 40;
  return `${text.slice(0, head)}
…[skraćeno zbog limita besplatnog API-ja]…
${text.slice(text.length - Math.max(0, tail))}`;
}

export class OpenAICompatTextProvider implements TextProvider {
  readonly mode = "live" as const;
  readonly name: CompatConfig["name"];
  readonly model: string;

  constructor(private readonly cfg: CompatConfig) {
    this.name = cfg.name;
    this.model = cfg.model;
  }

  private async call(messages: ChatMessage[], maxTokens: number): Promise<{ content: string; model: string; usage?: { inputTokens: number; outputTokens: number } }> {
    const key = `${this.name}:${this.model}`;
    const maxWait = this.cfg.maxRateLimitWaitMs ?? Infinity;
    for (let attempt = 0; ; attempt++) {
      // known to be out of quota and a fallback exists → skip without a request
      if (Number.isFinite(maxWait) && (cooldown.get(key) ?? 0) > Date.now()) throw new ProviderError(`${key}: kvota iscrpljena, preskačem na rezervni model`, false, "rate_limit");
      await paced(this.name, this.cfg.minIntervalMs ?? 0);
      try {
        return await this.callOnce(messages, maxTokens);
      } catch (err) {
        // Free tiers answer 402/429 with "retry after N s": wait exactly that long and try again (max 5×).
        const m = err instanceof ProviderError && err.kind === "rate_limit" ? /retry after (\d+)\s*s/i.exec(err.message) : null;
        if (!(err instanceof ProviderError && err.kind === "rate_limit") || attempt >= 5) throw err;
        const waitMs = (m ? Number(m[1]) + 2 : 20 * (attempt + 1)) * 1000;
        if (waitMs > maxWait) {
          // quota exhausted ("exceeded your current quota") lasts longer than a minute: remember it for 10 min
          cooldown.set(key, Date.now() + (/quota|per day|daily/i.test(err.message) ? 10 * 60_000 : waitMs));
          throw err;
        }
        const g = gates.get(this.name);
        if (g) g.next = Math.max(g.next, Date.now() + waitMs);
        else await sleep(waitMs);
      }
    }
  }

  private async callOnce(messages: ChatMessage[], maxTokens: number): Promise<{ content: string; model: string; usage?: { inputTokens: number; outputTokens: number } }> {
    const t0 = Date.now();
    const promptChars = messages.reduce((n, m) => n + m.content.length, 0);
    try {
      const out = await this.callHttp(messages, maxTokens);
      recordUsage({ provider: this.name, kind: "text", ok: true, ms: Date.now() - t0, model: out.model, status: 200, promptChars, tokensIn: out.usage?.inputTokens, tokensOut: out.usage?.outputTokens, limits: this.lastLimits });
      return out;
    } catch (err) {
      const pe = err instanceof ProviderError ? err : null;
      recordUsage({ provider: this.name, kind: "text", ok: false, ms: Date.now() - t0, model: this.model, status: this.lastStatus, promptChars, rateLimited: pe?.kind === "rate_limit", error: (err as Error).message, limits: this.lastLimits });
      throw err;
    }
  }

  private lastStatus: number | undefined;
  private lastLimits: Record<string, string> | undefined;

  private async callHttp(messages: ChatMessage[], maxTokens: number): Promise<{ content: string; model: string; usage?: { inputTokens: number; outputTokens: number } }> {
    this.lastStatus = undefined;
    this.lastLimits = undefined;
    let res: Response;
    try {
      res = await fetch(`${this.cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(this.cfg.apiKey ? { authorization: `Bearer ${this.cfg.apiKey}` } : {}) },
        body: JSON.stringify({
          model: this.cfg.model,
          messages,
          max_tokens: maxTokens,
          temperature: 0.7,
          ...(this.cfg.jsonMode === false ? {} : { response_format: { type: "json_object" } }),
        }),
        signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 180_000),
      });
    } catch (err) {
      throw new ProviderError(`Nema veze s ${this.name} API-jem: ${(err as Error).message}`, true, "network");
    }
    this.lastStatus = res.status;
    this.lastLimits = pickLimitHeaders(res.headers);
    if (!res.ok) {
      const text = (await res.text().catch(() => "")).slice(0, 300);
      const limited = res.status === 429 || (res.status === 402 && /limit/i.test(text));
      const kind = limited ? "rate_limit" : res.status === 401 || res.status === 403 ? "auth" : res.status >= 500 ? "server" : "bad_request";
      throw new ProviderError(`${this.name} API ${res.status}: ${text}`, limited || res.status >= 500, kind);
    }
    const json = (await res.json().catch(() => null)) as {
      model?: string;
      choices?: { message?: { content?: string | null }; finish_reason?: string }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    } | null;
    const content = json?.choices?.[0]?.message?.content ?? "";
    if (!content) throw new ProviderError(`${this.name} nije vratio sadržaj.`, true, "invalid_output");
    return {
      content,
      model: json?.model || this.cfg.model,
      usage: json?.usage ? { inputTokens: json.usage.prompt_tokens ?? 0, outputTokens: json.usage.completion_tokens ?? 0 } : undefined,
    };
  }

  async generate<T>(req: TextRequest<T>): Promise<TextResult<T>> {
    const system =
      `${req.system}\n\n` +
      `FORMAT ODGOVORA: vrati ISKLJUČIVO jedan valjan JSON objekt (bez markdowna, bez komentara) prema ovoj shemi (TypeScript notacija; ? = opcionalno, /*min-max*/ = broj elemenata, hex = #RRGGBB):\n${schemaForPrompt(req.schema as z.ZodType)}\n` +
      `Sva tekstualna polja piši na jeziku navedenom u zadatku (zadano hrvatski). Ne izmišljaj činjenice koje nisu u izvorima. Budi sažet: liste drži kratkima (najviše 5 stavki, osim ako zadatak traži više), rečenice kratke, kako bi JSON bio potpun.`;
    const budget = this.cfg.maxPromptChars ?? 400_000;
    // reserve room for one repair round (assistant echo + correction)
    const userBudget = Math.max(2000, budget - system.length - 3500);
    const messages: ChatMessage[] = [
      { role: "system", content: system },
      { role: "user", content: fitText(req.user, userBudget) },
    ];
    const echo = (t: string) => t.slice(0, Math.min(6000, Math.max(500, budget - messages.reduce((n, m) => n + m.content.length, 0) - 600)));
    const maxTokens = Math.min(req.maxTokens ?? 8000, 8000);
    let lastError = "";
    for (let round = 0; round < 2; round++) {
      const out = await this.call(messages, maxTokens);
      let parsed: unknown;
      try {
        parsed = extractJson(out.content);
      } catch (e) {
        lastError = (e as Error).message;
        messages.push({ role: "user", content: `Prethodni odgovor nije bio valjan ili potpun JSON (${lastError}). Vrati ponovno CIJELI odgovor kao kraći, potpun i valjan JSON objekt.` });
        continue;
      }
      const check = (req.schema as z.ZodType<T>).safeParse(parsed);
      if (check.success) return { data: check.data, model: out.model, servedBy: `${this.name}:${out.model}`, usage: out.usage };
      lastError = check.error.issues
        .slice(0, 6)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
      messages.push(
        { role: "assistant", content: echo(out.content) },
        { role: "user", content: `JSON ne prolazi validaciju: ${lastError}. Ispravi točno ta polja i vrati cijeli JSON objekt ponovno.` },
      );
    }
    throw new ProviderError(`Odgovor ne prolazi validaciju: ${lastError}`, true, "invalid_output");
  }
}
