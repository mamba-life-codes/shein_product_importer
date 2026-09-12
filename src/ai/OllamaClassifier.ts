import type { AIClassifier, ClassifyOptions } from "./AIClassifier.js";
import { ClassificationError } from "./ClassificationError.js";
import {
  getOllamaBaseUrl,
  getOllamaModel,
  getOllamaTimeoutMs,
} from "./config.js";
import {
  extractJsonText,
  ollamaChat,
  OllamaHttpError,
  type OllamaFetch,
} from "./ollamaClient.js";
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
 * Local Ollama implementation of AIClassifier.
 * When a product image is available, attaches it for vision-capable models
 * (e.g. gemma3:4b). Falls back to text/metadata if the image cannot be fetched.
 */
export class OllamaClassifier implements AIClassifier {
  constructor(
    private readonly options?: {
      baseUrl?: string;
      model?: string;
      fetchImpl?: OllamaFetch;
      timeoutMs?: number;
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

    const baseUrl = this.options?.baseUrl ?? getOllamaBaseUrl();
    const model = this.options?.model ?? getOllamaModel();
    const prompt = buildClassificationPrompt(enabled);
    const responseSchema = buildClassificationResponseJsonSchema(enabled);
    const resultSchema = createClassificationResultSchema(
      enabled.map((c) => c.name),
    );

    const productPayload = {
      id: product.id,
      name: product.name,
      attributes: product.attributes,
      sizes: product.sizes,
      colors: product.colors,
      primaryImage: product.primaryImage ?? null,
      imageCount: Array.isArray(product.images) ? product.images.length : 0,
    };

    const imageBase64 = await tryFetchImageBase64(
      product,
      this.options?.fetchImpl,
    );

    const userContent = imageBase64
      ? `${prompt}\n\nProduct to classify:\n${JSON.stringify(productPayload, null, 2)}\n\nA product image is attached. Use it together with the text facts. Do not invent attributes that are not supported by the facts or image.`
      : `${prompt}\n\nProduct to classify:\n${JSON.stringify(productPayload, null, 2)}`;

    let rawText: string;
    try {
      rawText = await ollamaChat({
        baseUrl,
        model,
        temperature: 0,
        timeoutMs: this.options?.timeoutMs ?? getOllamaTimeoutMs(),
        fetchImpl: this.options?.fetchImpl,
        format: responseSchema as unknown as Record<string, unknown>,
        messages: [
          {
            role: "system",
            content:
              "You are a product classifier. Reply with JSON only. Never invent categories outside the allowed list.",
          },
          {
            role: "user",
            content: userContent,
            ...(imageBase64 ? { images: [imageBase64] } : {}),
          },
        ],
      });
    } catch (error) {
      throw mapOllamaClassificationError(error);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(extractJsonText(rawText));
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

async function tryFetchImageBase64(
  product: ClassifyProductInput,
  fetchImpl?: OllamaFetch,
): Promise<string | null> {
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

  const doFetch = fetchImpl ?? fetch;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
    const response = await doFetch(imageUrl, {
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

    return buffer.toString("base64");
  } catch {
    return null;
  }
}

function mapOllamaClassificationError(error: unknown): ClassificationError {
  if (error instanceof ClassificationError) {
    return error;
  }
  if (error instanceof OllamaHttpError) {
    return new ClassificationError(error.code, error.message);
  }
  return new ClassificationError(
    "provider_error",
    "Classification failed: Ollama is unavailable.",
  );
}
