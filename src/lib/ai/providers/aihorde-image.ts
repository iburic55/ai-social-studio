import sharp from "sharp";
import { ProviderError, type ImageRequest, type ImageResult } from "./types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const API = "https://aihorde.net/api/v2";

/**
 * FREE image fallback: AI Horde — a volunteer-run, open Stable Diffusion network.
 * Anonymous key "0000000000" works without registration (lower queue priority).
 * Async: submit → poll → download. Anonymous limit is 576×576 px of work: we render at 448×704 / 576×576 and upscale
 * with sharp (the image is a background behind typography and the packshot layer).
 */
export async function hordeGenerate(req: ImageRequest, opts: { apiKey?: string; models?: string[]; timeoutMs?: number } = {}): Promise<ImageResult> {
  const apikey = opts.apiKey || "0000000000";
  const portrait = req.height > req.width;
  const w = portrait ? 448 : 576;
  const h = portrait ? 704 : 576;
  const headers = { "content-type": "application/json", apikey, "Client-Agent": "ai-social-studio:2.0:anonymous" };
  const prompt = req.prompt.replace(/\s+/g, " ").trim().slice(0, 900);
  const body = {
    prompt: `${prompt} ### person, people, man, woman, face, portrait, body, hands, athlete, text, letters, logo, watermark, product, packaging, bottle, label, deformed, blurry`,
    params: { width: w, height: h, steps: 20, cfg_scale: 6.5, sampler_name: "k_euler_a", n: 1, seed: String([...req.seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 1_000_000) },
    models: opts.models ?? ["ICBINP - I Can't Believe It's Not Photography", "Deliberate", "stable_diffusion"],
    nsfw: false,
    censor_nsfw: true,
    r2: true,
    shared: false,
  };
  let sub: Response;
  try {
    sub = await fetch(`${API}/generate/async`, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  } catch (err) {
    throw new ProviderError(`Nema veze s AI Horde: ${(err as Error).message}`, true, "network");
  }
  const subJson = (await sub.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!sub.ok || !subJson.id) throw new ProviderError(`AI Horde ${sub.status}: ${subJson.message ?? ""}`.slice(0, 200), sub.status >= 500 || sub.status === 429, sub.status === 429 ? "rate_limit" : "server");

  const deadline = Date.now() + (opts.timeoutMs ?? 8 * 60_000);
  while (Date.now() < deadline) {
    await sleep(5000);
    const chk = (await fetch(`${API}/generate/check/${subJson.id}`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.json()).catch(() => null)) as { done?: boolean; faulted?: boolean; is_possible?: boolean } | null;
    if (!chk) continue;
    if (chk.faulted || chk.is_possible === false) break;
    if (!chk.done) continue;
    const st = (await fetch(`${API}/generate/status/${subJson.id}`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.json())) as { generations?: { img: string; model: string; censored?: boolean }[] };
    const g = st.generations?.[0];
    if (!g?.img || g.censored) break;
    const imgRes = await fetch(g.img, { signal: AbortSignal.timeout(60_000) });
    if (!imgRes.ok) break;
    const raw = Buffer.from(await imgRes.arrayBuffer());
    const data = await sharp(raw).resize(req.width, req.height, { fit: "cover", kernel: "lanczos3" }).png().toBuffer();
    return { data, mimeType: "image/png", width: req.width, height: req.height, model: `aihorde-${g.model}`, provider: "aihorde", mode: "live" };
  }
  await fetch(`${API}/generate/status/${subJson.id}`, { method: "DELETE" }).catch(() => undefined);
  throw new ProviderError("AI Horde nije stigao generirati sliku na vrijeme.", true, "server");
}
