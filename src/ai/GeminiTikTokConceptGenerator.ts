import {
  ApiError,
  createPartFromBase64,
  createPartFromText,
  GoogleGenAI,
  type Part,
} from "@google/genai";
import type { AITikTokConceptGenerator } from "./AITikTokConceptGenerator.js";
import { TikTokConceptError } from "./TikTokConceptError.js";
import { getGeminiModel } from "./config.js";
import { buildTikTokConceptPrompt } from "./tiktokConceptPrompt.js";
import {
  tikTokCreativeConceptJsonSchema,
  tikTokCreativeConceptSchema,
  type TikTokConceptGenerateInput,
  type TikTokCreativeConceptResult,
} from "./tiktokConceptSchema.js";
import {
  collectRetailerTokensFromProducts,
  scrubConceptRetailerNames,
  scrubRetailerNamesFromText,
} from "../tiktok/retailerProtection.js";
import {
  assertProductCountForFormat,
  formatsCompatibleWithCount,
  getTikTokFormat,
} from "../tiktok/formats.js";
import { buildCleanProductForAi } from "../products/ProductTitleNormalizer.js";
import { getTikTokBrandSettingsService } from "../settings/TikTokBrandSettingsService.js";

const IMAGE_FETCH_TIMEOUT_MS = 8_000;
const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

export class GeminiTikTokConceptGenerator implements AITikTokConceptGenerator {
  constructor(
    private readonly options?: {
      apiKey?: string;
      model?: string;
    },
  ) {}

  async generateConcept(
    input: TikTokConceptGenerateInput,
  ): Promise<TikTokCreativeConceptResult> {
    validateProductSelection(input);

    const apiKey = this.options?.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new TikTokConceptError(
        "missing_api_key",
        "GEMINI_API_KEY is not configured on the server.",
      );
    }

    const model = this.options?.model ?? getGeminiModel();
    const ai = new GoogleGenAI({ apiKey });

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

    const parts: Part[] = [
      createPartFromText(
        buildTikTokConceptPrompt({
          productCount: input.products.length,
          formatPreference: input.formatPreference ?? "ai_choose",
          recentFormats: input.recentFormats ?? [],
          recentConcepts: input.recentConcepts ?? [],
          tone: input.tone,
          brandName: getTikTokBrandSettingsService().get().brandName,
        }),
      ),
      createPartFromText(
        `Clean products (no prices, no raw SHEIN titles, no seller names):\n${JSON.stringify(productsPayload, null, 2)}`,
      ),
    ];

    for (const product of input.products.slice(0, 4)) {
      const imagePart = await tryBuildImagePart(product);
      if (imagePart) {
        parts.push(imagePart);
      }
    }

    let rawText: string | undefined;
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.8,
          responseMimeType: "application/json",
          responseJsonSchema: tikTokCreativeConceptJsonSchema,
        },
      });
      rawText = response.text;
    } catch (error) {
      throw mapGeminiError(error);
    }

    return parseAndValidateConcept(rawText, input);
  }
}

export function validateProductSelection(
  input: TikTokConceptGenerateInput,
): void {
  const count = input.products.length;
  const preference = input.formatPreference ?? "ai_choose";
  if (preference !== "ai_choose") {
    try {
      assertProductCountForFormat(preference, count);
    } catch (error) {
      throw new TikTokConceptError(
        "invalid_product_count",
        error instanceof Error ? error.message : "Invalid product count.",
      );
    }
    return;
  }
  if (formatsCompatibleWithCount(count).length === 0) {
    throw new TikTokConceptError(
      "invalid_product_count",
      `No TikTok format supports ${count} product(s).`,
    );
  }
}

export function parseAndValidateConcept(
  rawText: string | undefined,
  input: TikTokConceptGenerateInput,
): TikTokCreativeConceptResult {
  if (!rawText || !rawText.trim()) {
    throw new TikTokConceptError(
      "empty_response",
      "Unable to generate TikTok concept. Please try again.",
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new TikTokConceptError(
      "invalid_json",
      "Unable to generate TikTok concept. Please try again.",
    );
  }

  const validated = tikTokCreativeConceptSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new TikTokConceptError(
      "invalid_schema",
      "Unable to generate TikTok concept. Please try again.",
    );
  }

  const preference = input.formatPreference ?? "ai_choose";
  let concept = validated.data;

  if (preference !== "ai_choose" && concept.format !== preference) {
    concept = { ...concept, format: preference };
  }

  if (!getTikTokFormat(concept.format)) {
    throw new TikTokConceptError(
      "unsupported_format",
      "AI returned an unsupported TikTok format.",
    );
  }

  try {
    assertProductCountForFormat(concept.format, input.products.length);
  } catch (error) {
    const fallback = formatsCompatibleWithCount(input.products.length)[0];
    if (!fallback) {
      throw new TikTokConceptError(
        "invalid_product_count",
        error instanceof Error ? error.message : "Invalid product count.",
      );
    }
    concept = { ...concept, format: fallback.id };
  }

  const retailers = collectRetailerTokensFromProducts(input.products);
  concept = scrubConceptRetailerNames(concept, retailers);

  if (concept.marketingTitles?.length) {
    concept = {
      ...concept,
      marketingTitles: concept.marketingTitles.map((title) =>
        scrubRetailerNamesFromText(title, retailers),
      ),
    };
  }

  if (!concept.hook.trim() || !concept.description.trim() || !concept.cta.trim()) {
    throw new TikTokConceptError(
      "invalid_schema",
      "Unable to generate TikTok concept. Please try again.",
    );
  }

  return concept;
}

async function tryBuildImagePart(product: {
  primaryImage?: string | null;
  images?: string[];
}): Promise<Part | null> {
  const url =
    (typeof product.primaryImage === "string" && product.primaryImage.trim()) ||
    product.images?.find((u) => typeof u === "string" && u.trim()) ||
    null;
  if (!url || !/^https?:\/\//i.test(url)) {
    return null;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) {
      return null;
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > IMAGE_MAX_BYTES) {
      return null;
    }
    const mimeType =
      response.headers.get("content-type")?.split(";")[0]?.trim() ||
      "image/jpeg";
    if (!mimeType.startsWith("image/")) {
      return null;
    }
    return createPartFromBase64(buffer.toString("base64"), mimeType);
  } catch {
    return null;
  }
}

function mapGeminiError(error: unknown): TikTokConceptError {
  if (error instanceof ApiError) {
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
