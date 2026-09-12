import type { AIContentGenerator } from "./AIContentGenerator.js";
import { ContentGenerationError } from "./ContentGenerationError.js";
import {
  getOllamaBaseUrl,
  getOllamaModel,
  getOllamaTimeoutMs,
} from "./config.js";
import { CONTENT_GENERATION_PROMPT } from "./contentPrompt.js";
import {
  marketingDescriptionJsonSchema,
  marketingDescriptionSchema,
  type ContentGenerationResult,
  type GenerateContentInput,
} from "./contentSchema.js";
import {
  extractJsonText,
  ollamaChat,
  OllamaHttpError,
  type OllamaFetch,
} from "./ollamaClient.js";
import { getSocialContentSettingsService } from "../settings/index.js";
import { assembleSocialContentResult } from "../social/index.js";

/**
 * Local Ollama implementation of AIContentGenerator.
 * AI returns marketing description only; SocialPostBuilder assembles the caption.
 */
export class OllamaContentGenerator implements AIContentGenerator {
  constructor(
    private readonly options?: {
      baseUrl?: string;
      model?: string;
      fetchImpl?: OllamaFetch;
      timeoutMs?: number;
    },
  ) {}

  async generateContent(
    product: GenerateContentInput,
  ): Promise<ContentGenerationResult> {
    const baseUrl = this.options?.baseUrl ?? getOllamaBaseUrl();
    const model = this.options?.model ?? getOllamaModel();

    const productPayload = {
      id: product.id,
      name: product.name,
      category: product.category ?? null,
      attributes: product.attributes,
      sizes: product.sizes,
      colors: product.colors,
    };

    let rawText: string;
    try {
      rawText = await ollamaChat({
        baseUrl,
        model,
        temperature: 0.7,
        timeoutMs: this.options?.timeoutMs ?? getOllamaTimeoutMs(),
        fetchImpl: this.options?.fetchImpl,
        format: marketingDescriptionJsonSchema as unknown as Record<
          string,
          unknown
        >,
        messages: [
          {
            role: "system",
            content:
              "You write short fashion marketing lines. Reply with JSON only: {\"description\":\"...\"}. Never include prices, contacts, size lists, or color lists.",
          },
          {
            role: "user",
            content: `${CONTENT_GENERATION_PROMPT}\n\nProduct facts (do not invent beyond these):\n${JSON.stringify(productPayload, null, 2)}`,
          },
        ],
      });
    } catch (error) {
      throw mapOllamaContentError(error);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(extractJsonText(rawText));
    } catch {
      throw new ContentGenerationError(
        "invalid_json",
        "Unable to generate content. Please try again.",
      );
    }

    const validated = marketingDescriptionSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ContentGenerationError(
        "invalid_schema",
        "Unable to generate content. Please try again.",
      );
    }

    return assembleSocialContentResult({
      product: {
        name: product.name,
        category: product.category,
        sizes: product.sizes,
        colors: product.colors,
      },
      description: validated.data.description,
      settings: getSocialContentSettingsService().get(),
    });
  }
}

function mapOllamaContentError(error: unknown): ContentGenerationError {
  if (error instanceof ContentGenerationError) {
    return error;
  }
  if (error instanceof OllamaHttpError) {
    return new ContentGenerationError(error.code, error.message);
  }
  return new ContentGenerationError(
    "provider_error",
    "Unable to generate content. Please try again.",
  );
}
