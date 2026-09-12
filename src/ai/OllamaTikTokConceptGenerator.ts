import type { AITikTokConceptGenerator } from "./AITikTokConceptGenerator.js";
import {
  parseAndValidateConcept,
  validateProductSelection,
} from "./GeminiTikTokConceptGenerator.js";
import { TikTokConceptError } from "./TikTokConceptError.js";
import {
  getOllamaBaseUrl,
  getOllamaModel,
  getOllamaTimeoutMs,
} from "./config.js";
import { buildTikTokConceptPrompt } from "./tiktokConceptPrompt.js";
import {
  tikTokCreativeConceptJsonSchema,
  type TikTokConceptGenerateInput,
  type TikTokCreativeConceptResult,
} from "./tiktokConceptSchema.js";
import {
  extractJsonText,
  ollamaChat,
  OllamaHttpError,
  type OllamaFetch,
} from "./ollamaClient.js";
import { buildCleanProductForAi } from "../products/ProductTitleNormalizer.js";
import { getTikTokBrandSettingsService } from "../settings/TikTokBrandSettingsService.js";

export class OllamaTikTokConceptGenerator implements AITikTokConceptGenerator {
  constructor(
    private readonly options?: {
      baseUrl?: string;
      model?: string;
      fetchImpl?: OllamaFetch;
      timeoutMs?: number;
    },
  ) {}

  async generateConcept(
    input: TikTokConceptGenerateInput,
  ): Promise<TikTokCreativeConceptResult> {
    validateProductSelection(input);

    const baseUrl = this.options?.baseUrl ?? getOllamaBaseUrl();
    const model = this.options?.model ?? getOllamaModel();
    const brandName = getTikTokBrandSettingsService().get().brandName;

    const productsPayload = input.products.map((p) =>
      buildCleanProductForAi({
        id: p.id,
        name: p.name,
        category: p.category ?? null,
        sizes: p.sizes,
        colors: p.colors,
        attributes: [],
      }),
    );

    const prompt = buildTikTokConceptPrompt({
      productCount: input.products.length,
      formatPreference: input.formatPreference ?? "ai_choose",
      recentFormats: input.recentFormats ?? [],
      recentConcepts: input.recentConcepts ?? [],
      tone: input.tone,
      brandName,
    });

    let rawText: string;
    try {
      rawText = await ollamaChat({
        baseUrl,
        model,
        temperature: 0.8,
        timeoutMs: this.options?.timeoutMs ?? getOllamaTimeoutMs(),
        fetchImpl: this.options?.fetchImpl,
        format: tikTokCreativeConceptJsonSchema as unknown as Record<
          string,
          unknown
        >,
        messages: [
          {
            role: "system",
            content: `You are a TikTok fashion creative director for "${brandName}". Reply with JSON only: {"format":"...","hook":"...","description":"...","cta":"..."}. Never mention SHEIN or seller/store names. Never copy raw product titles. Use cleanName/category/sizes/colors/attributes only.`,
          },
          {
            role: "user",
            content: `${prompt}\n\nClean products (no prices, no raw SHEIN titles):\n${JSON.stringify(productsPayload, null, 2)}`,
          },
        ],
      });
    } catch (error) {
      throw mapOllamaError(error);
    }

    return parseAndValidateConcept(extractJsonText(rawText) ?? rawText, input);
  }
}

function mapOllamaError(error: unknown): TikTokConceptError {
  if (error instanceof OllamaHttpError) {
    if (error.code === "timeout") {
      return new TikTokConceptError(
        "timeout",
        "TikTok concept generation timed out. Please try again.",
      );
    }
    if (error.code === "provider_unavailable") {
      return new TikTokConceptError(
        "provider_unavailable",
        "Ollama is not available. Please try again.",
      );
    }
    return new TikTokConceptError(
      "api_error",
      "Unable to generate TikTok concept. Please try again.",
    );
  }
  return new TikTokConceptError(
    "api_error",
    "Unable to generate TikTok concept. Please try again.",
  );
}
