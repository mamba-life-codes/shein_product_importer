import {
  ApiError,
  createPartFromBase64,
  createPartFromText,
  GoogleGenAI,
  type Part,
} from "@google/genai";
import type { AIClassifier, ClassifyOptions } from "./AIClassifier.js";
import { ClassificationError } from "./ClassificationError.js";
import { getGeminiModel } from "./config.js";
import { buildClassificationPrompt } from "./prompt.js";
import {
  buildClassificationResponseJsonSchema,
  createClassificationResultSchema,
  type ClassificationResult,
  type ClassifyProductInput,
} from "./schemas.js";

const IMAGE_FETCH_TIMEOUT_MS = 8_000;
const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Gemini implementation of AIClassifier.
 * Server-side only — never import from the React frontend.
 */
export class GeminiClassifier implements AIClassifier {
  constructor(
    private readonly options?: {
      apiKey?: string;
      model?: string;
    },
  ) {}

  async classifyProduct(
    product: ClassifyProductInput,
    options: ClassifyOptions,
  ): Promise<ClassificationResult> {
    const enabled = options.enabledCategories.filter((c) => c.enabled);
    if (enabled.length === 0) {
      throw new ClassificationError(
        "no_categories",
        "No enabled categories configured for classification.",
      );
    }

    const apiKey = this.options?.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new ClassificationError(
        "missing_api_key",
        "GEMINI_API_KEY is not configured on the server.",
      );
    }

    const model = this.options?.model ?? getGeminiModel();
    const ai = new GoogleGenAI({ apiKey });

    const productPayload = {
      id: product.id,
      name: product.name,
      attributes: product.attributes,
      sizes: product.sizes,
      colors: product.colors,
    };

    const prompt = buildClassificationPrompt(enabled);
    const responseSchema = buildClassificationResponseJsonSchema(enabled);
    const resultSchema = createClassificationResultSchema(
      enabled.map((c) => c.name),
    );

    const parts: Part[] = [
      createPartFromText(prompt),
      createPartFromText(
        `Product to classify:\n${JSON.stringify(productPayload, null, 2)}`,
      ),
    ];

    const imagePart = await tryBuildImagePart(product);
    if (imagePart) {
      parts.push(imagePart);
    }

    let rawText: string | undefined;
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0,
          responseMimeType: "application/json",
          responseJsonSchema: responseSchema,
        },
      });
      rawText = response.text;
    } catch (error) {
      throw mapGeminiError(error);
    }

    if (!rawText || !rawText.trim()) {
      throw new ClassificationError(
        "empty_response",
        "Classification failed: empty model response.",
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new ClassificationError(
        "invalid_json",
        "Classification failed: model returned invalid JSON.",
      );
    }

    const validated = resultSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ClassificationError(
        "invalid_schema",
        "Classification failed: model output failed validation.",
      );
    }

    const matched = enabled.find((c) => c.name === validated.data.category);
    if (!matched) {
      throw new ClassificationError(
        "invalid_schema",
        "Classification failed: category is not enabled.",
      );
    }

    return {
      category: matched.id,
      confidence: validated.data.confidence,
      reason: validated.data.reason,
    };
  }
}

function mapGeminiError(error: unknown): ClassificationError {
  if (error instanceof ClassificationError) {
    return error;
  }

  if (error instanceof ApiError) {
    if (error.status === 429) {
      return new ClassificationError(
        "rate_limit",
        "AI rate limit reached. Please try again later.",
      );
    }
    if (error.status === 404) {
      return new ClassificationError(
        "model_unavailable",
        "Classification failed: Gemini model not available. Check GEMINI_MODEL.",
      );
    }
    if (error.status === 401 || error.status === 403) {
      return new ClassificationError(
        "auth_error",
        "Classification failed: Gemini authentication error.",
      );
    }
    if (error.status === 408 || error.status === 504) {
      return new ClassificationError(
        "timeout",
        "Classification failed: Gemini request timed out.",
      );
    }
    return new ClassificationError(
      "provider_error",
      "Classification failed: Gemini is unavailable.",
    );
  }

  const message = error instanceof Error ? error.message : String(error);
  if (/timeout|aborted|AbortError/i.test(message)) {
    return new ClassificationError(
      "timeout",
      "Classification failed: Gemini request timed out.",
    );
  }

  return new ClassificationError(
    "provider_error",
    "Classification failed: Gemini is unavailable.",
  );
}

async function tryBuildImagePart(
  product: ClassifyProductInput,
): Promise<Part | null> {
  const candidates = [
    product.primaryImage,
    ...(product.images ?? []),
  ].filter((value): value is string => typeof value === "string" && value.length > 0);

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
