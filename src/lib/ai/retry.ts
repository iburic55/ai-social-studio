import { ProviderError } from "./providers/types";

export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: { retries?: number; baseMs?: number; onRetry?: (err: unknown, attempt: number) => void } = {}): Promise<{ value: T; attempts: number }> {
  const retries = opts.retries ?? 2;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    try {
      return { value: await fn(attempt), attempts: attempt };
    } catch (err) {
      lastErr = err;
      const retryable = err instanceof ProviderError ? err.retryable : false;
      if (!retryable || attempt > retries) break;
      opts.onRetry?.(err, attempt);
      const delay = (opts.baseMs ?? 800) * 2 ** (attempt - 1) * (0.75 + Math.random() * 0.5);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}
