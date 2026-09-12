import type { AITikTokPlanGenerator } from "./AITikTokPlanGenerator.js";
import {
  parseAndValidatePlan,
  validatePlanProductSelection,
} from "./GeminiTikTokPlanGenerator.js";
import { TikTokConceptError } from "./TikTokConceptError.js";
import {
  getOllamaBaseUrl,
  getOllamaModel,
  getOllamaTimeoutMs,
} from "./config.js";
import { buildTikTokPlanPrompt } from "./tiktokPlanPrompt.js";
import {
  tikTokPlanGenerateInputSchema,
  tikTokPlanResultJsonSchema,
  type TikTokPlanGenerateInput,
  type TikTokPlanResult,
} from "./tiktokPlanSchema.js";
import {
  extractJsonText,
  ollamaChat,
  OllamaHttpError,
  type OllamaFetch,
} from "./ollamaClient.js";
import { buildCleanProductForAi } from "../products/ProductTitleNormalizer.js";
import { getTikTokBrandSettingsService } from "../settings/TikTokBrandSettingsService.js";

export class OllamaTikTokPlanGenerator implements AITikTokPlanGenerator {
  constructor(
    private readonly options?: {
      baseUrl?: string;
      model?: string;
      fetchImpl?: OllamaFetch;
      timeoutMs?: number;
    },
  ) {}

  async generatePlan(input: TikTokPlanGenerateInput): Promise<TikTokPlanResult> {
    const parsedInput = tikTokPlanGenerateInputSchema.parse(input);
    validatePlanProductSelection(parsedInput.products);

    const baseUrl = this.options?.baseUrl ?? getOllamaBaseUrl();
    const model = this.options?.model ?? getOllamaModel();
    const brandName = getTikTokBrandSettingsService().get().brandName;

    const productsPayload = parsedInput.products.map((p) =>
      buildCleanProductForAi({
        id: p.id,
        name: p.name,
        category: p.category ?? null,
        sizes: p.sizes ?? [],
        colors: p.colors ?? [],
        attributes: [],
      }),
    );

    const prompt = buildTikTokPlanPrompt({
      productCount: parsedInput.products.length,
      requestedPostCount: parsedInput.requestedPostCount,
      recentFormats: parsedInput.recentFormats,
      recentConcepts: parsedInput.recentConcepts,
      recentProductUsage: parsedInput.recentProductUsage,
      brandName,
    });

    let rawText: string;
    try {
      rawText = await ollamaChat({
        baseUrl,
        model,
        temperature: 0.75,
        timeoutMs: this.options?.timeoutMs ?? getOllamaTimeoutMs(),
        fetchImpl: this.options?.fetchImpl,
        format: tikTokPlanResultJsonSchema as unknown as Record<string, unknown>,
        messages: [
          {
            role: "system",
            content: `You are a TikTok content planner for "${brandName}". Reply with JSON only: {"posts":[{"format":"...","productIds":["..."],"hook":"...","reason":"..."}]}. Never mention SHEIN or seller names. Never include prices.`,
          },
          {
            role: "user",
            content: `${prompt}\n\nClean products:\n${JSON.stringify(productsPayload, null, 2)}`,
          },
        ],
      });
    } catch (error) {
      throw mapOllamaPlanError(error);
    }

    return parseAndValidatePlan(extractJsonText(rawText) ?? rawText, parsedInput);
  }
}

function mapOllamaPlanError(error: unknown): TikTokConceptError {
  if (error instanceof OllamaHttpError) {
    if (error.code === "timeout") {
      return new TikTokConceptError(
        "timeout",
        "Content plan generation timed out. Please try again.",
      );
    }
    return new TikTokConceptError(
      "provider_error",
      "Ollama is unavailable.",
    );
  }
  return new TikTokConceptError(
    "provider_error",
    "Unable to create content plan. Please try again.",
  );
}
