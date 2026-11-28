import { renderBackdropPng } from "@/lib/render/backdrop";
import { ProviderError, type ImageProvider, type ImageRequest, type ImageResult, type TextProvider, type TextRequest, type TextResult } from "./types";

/**
 * MOCK text provider: returns the stage's deterministic template output.
 * It never claims to be AI — every row it produces is stored with mode "mock".
 */
export class MockTextProvider implements TextProvider {
  readonly name = "mock" as const;
  readonly mode = "mock" as const;
  readonly model = "deterministic-templates-v1";
  async generate<T>(req: TextRequest<T>): Promise<TextResult<T>> {
    const data = req.mock();
    const check = req.schema.safeParse(data);
    if (!check.success) throw new ProviderError(`Mock predložak ne prolazi shemu: ${check.error.issues[0]?.message}`, false, "invalid_output");
    return { data: check.data, model: this.model };
  }
}

/** MOCK image provider: local procedural backdrop renderer (no AI, no product, no text). */
export class MockImageProvider implements ImageProvider {
  readonly name = "mock" as const;
  readonly mode = "mock" as const;
  readonly model = "procedural-backdrop-v1";
  async generate(req: ImageRequest): Promise<ImageResult> {
    const data = renderBackdropPng({ seed: req.seed + req.prompt, width: req.width, height: req.height, bg: req.palette.bg, accent: req.palette.accent });
    return { data, mimeType: "image/png", width: req.width, height: req.height, model: this.model };
  }
}
