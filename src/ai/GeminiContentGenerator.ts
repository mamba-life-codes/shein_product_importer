import {
  ApiError,
  createPartFromBase64,
  createPartFromText,
  GoogleGenAI,
  type Part,
} from "@google/genai";
import type { AIContentGenerator } from "./AIContentGenerator.js";
import { ContentGenerationError } from "./ContentGenerationError.js";
import { getGeminiModel } from "./config.js";
import { CONTENT_GENERATION_PROMPT } from "./contentPrompt.js";
import {
  marketingDescriptionJsonSchema,
  marketingDescriptionSchema,
  type ContentGenerationResult,
  type GenerateContentInput,
} from "./contentSchema.js";
import { getSocialContentSettingsService } from "../settings/index.js";
import { assembleSocialContentResult } from "../social/index.js";

const IMAGE_FETCH_TIMEOUT_MS = 8_000;
const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Gemini implementation of AIContentGenerator.
 * AI returns marketing description only; SocialPostBuilder assembles the caption.
 */
export class GeminiContentGenerator implements AIContentGenerator {
  constructor(
    private readonly options?: {
      apiKey?: string;
      model?: string;
    },
  ) {}

  async generateContent(
    product: GenerateContentInput,
  ): Promise<ContentGenerationResult> {
    const apiKey = this.options?.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new ContentGenerationError(
        "missing_api_key",
        "GEMINI_API_KEY is not configured on the server.",
      );
    }

    const model = this.options?.model ?? getGeminiModel();
    const ai = new GoogleGenAI({ apiKey });

    const productPayload = {
      id: product.id,
      name: product.name,
      category: product.category ?? null,
      attributes: product.attributes,
      sizes: product.sizes,
      colors: product.colors,
    };

    const parts: Part[] = [
      createPartFromText(CONTENT_GENERATION_PROMPT),
      createPartFromText(
        `Product facts (do not invent beyond these):\n${JSON.stringify(productPayload, null, 2)}`,
      ),
    ];

    const imagePart = await tryBuildImagePart(product);
    if (imagePart) {
      parts.push(imagePart);
      parts.push(
        createPartFromText(
          "An image is attached for visual style only. Do not invent sizes, colors, materials, or specs from the image if they are not listed in the product facts.",
        ),
      );
    }

    let rawText: string | undefined;
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.7,
          responseMimeType: "application/json",
          responseJsonSchema: marketingDescriptionJsonSchema,
        },
      });
      rawText = response.text;
    } catch (error) {
      throw mapGeminiError(error);
    }

    if (!rawText || !rawText.trim()) {
      throw new ContentGenerationError(
        "empty_response",
        "Unable to generate content. Please try again.",
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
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

function mapGeminiError(error: unknown): ContentGenerationError {
  if (error instanceof ContentGenerationError) {
    return error;
  }

  if (error instanceof ApiError) {
    if (error.status === 429) {
      return new ContentGenerationError(
        "rate_limit",
        "AI rate limit reached. Please try again later.",
      );
    }
    if (error.status === 404) {
      return new ContentGenerationError(
        "model_unavailable",
        "Unable to generate content. Please try again.",
      );
    }
    if (error.status === 401 || error.status === 403) {
      return new ContentGenerationError(
        "auth_error",
        "Unable to generate content. Please try again.",
      );
    }
    if (error.status === 408 || error.status === 504) {
      return new ContentGenerationError(
        "timeout",
        "Unable to generate content. Please try again.",
      );
    }
    return new ContentGenerationError(
      "provider_error",
      "Unable to generate content. Please try again.",
    );
  }

  const message = error instanceof Error ? error.message : String(error);
  if (/timeout|aborted|AbortError/i.test(message)) {
    return new ContentGenerationError(
      "timeout",
      "Unable to generate content. Please try again.",
    );
  }

  return new ContentGenerationError(
    "provider_error",
    "Unable to generate content. Please try again.",
  );
}

async function tryBuildImagePart(
  product: GenerateContentInput,
): Promise<Part | null> {
  const candidates = [
    product.primaryImage,
    ...(product.images ?? []),
  ].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );

  const imageUrl = candidates.find((url) => /^https?:\/\//i.test(url));
  if (!imageUrl) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
    const response = await fetch(imageUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: { Accept: "image/*" },
    });
    clearTimeout(timer);

    if (!response.ok) {
      return null;
    }

    const contentTypeHeader = response.headers.get("content-type") ?? "";
    const mimeType = contentTypeHeader.split(";")[0]?.trim() || "image/jpeg";
    if (!mimeType.startsWith("image/")) {
      return null;
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0 || buffer.length > IMAGE_MAX_BYTES) {
      return null;
    }

    return createPartFromBase64(buffer.toString("base64"), mimeType);
  } catch {
    return null;
  }
}
