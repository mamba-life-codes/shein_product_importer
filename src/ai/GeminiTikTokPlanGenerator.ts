import { ApiError, GoogleGenAI } from "@google/genai";
import type { AITikTokPlanGenerator } from "./AITikTokPlanGenerator.js";
import { TikTokConceptError } from "./TikTokConceptError.js";
import { getGeminiModel } from "./config.js";
import { buildTikTokPlanPrompt } from "./tiktokPlanPrompt.js";
import {
  tikTokPlanGenerateInputSchema,
  tikTokPlanResultJsonSchema,
  tikTokPlanResultSchema,
  type TikTokPlanGenerateInput,
  type TikTokPlanResult,
} from "./tiktokPlanSchema.js";
import {
  coerceFormatForProductCount,
  getTikTokFormat,
  type TikTokFormatId,
} from "../tiktok/formats.js";
import { buildCleanProductForAi } from "../products/ProductTitleNormalizer.js";
import { getTikTokBrandSettingsService } from "../settings/TikTokBrandSettingsService.js";
import {
  PLAN_MAX_PRODUCTS,
  PLAN_MIN_PRODUCTS,
} from "../tiktok/planTypes.js";
import { scrubRetailerNamesFromText } from "../tiktok/retailerProtection.js";
import { collectRetailerTokensFromProducts } from "../tiktok/retailerProtection.js";

export class GeminiTikTokPlanGenerator implements AITikTokPlanGenerator {
  constructor(
    private readonly options?: {
      apiKey?: string;
      model?: string;
    },
  ) {}

  async generatePlan(input: TikTokPlanGenerateInput): Promise<TikTokPlanResult> {
    const parsedInput = tikTokPlanGenerateInputSchema.parse(input);
    validatePlanProductSelection(parsedInput.products);

    const apiKey = this.options?.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new TikTokConceptError(
        "missing_api_key",
        "GEMINI_API_KEY is not configured on the server.",
      );
    }

    const model = this.options?.model ?? getGeminiModel();
    const ai = new GoogleGenAI({ apiKey });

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

    let rawText: string | undefined;
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: buildTikTokPlanPrompt({
                  productCount: parsedInput.products.length,
                  requestedPostCount: parsedInput.requestedPostCount,
                  recentFormats: parsedInput.recentFormats,
                  recentConcepts: parsedInput.recentConcepts,
                  recentProductUsage: parsedInput.recentProductUsage,
                  brandName: getTikTokBrandSettingsService().get().brandName,
                }),
              },
              {
                text: `Clean products (no prices, no raw SHEIN titles):\n${JSON.stringify(productsPayload, null, 2)}`,
              },
            ],
          },
        ],
        config: {
          temperature: 0.75,
          responseMimeType: "application/json",
          responseJsonSchema: tikTokPlanResultJsonSchema,
        },
      });
      rawText = response.text;
    } catch (error) {
      throw mapGeminiPlanError(error);
    }

    return parseAndValidatePlan(rawText ?? "", parsedInput);
  }
}

export function validatePlanProductSelection(
  products: { id: string }[],
): void {
  if (products.length < PLAN_MIN_PRODUCTS) {
    throw new TikTokConceptError(
      "invalid_product_count",
      `Select at least ${PLAN_MIN_PRODUCTS} products for a content plan.`,
    );
  }
  if (products.length > PLAN_MAX_PRODUCTS) {
    throw new TikTokConceptError(
      "invalid_product_count",
      `Please select ${PLAN_MAX_PRODUCTS} products or fewer for one content plan.`,
    );
  }
}

export function parseAndValidatePlan(
  rawText: string,
  input: TikTokPlanGenerateInput,
): TikTokPlanResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new TikTokConceptError(
      "invalid_schema",
      "Unable to create content plan. Please try again.",
    );
  }

  const result = tikTokPlanResultSchema.safeParse(parsed);
  if (!result.success) {
    throw new TikTokConceptError(
      "invalid_schema",
      "Unable to create content plan. Please try again.",
    );
  }

  const allowedIds = new Set(input.products.map((p) => p.id));
  const retailers = collectRetailerTokensFromProducts(
    input.products.map((p) => ({ name: p.name })),
  );

  const posts = result.data.posts.map((post) => {
    if (!getTikTokFormat(post.format)) {
      throw new TikTokConceptError(
        "unsupported_format",
        `Unsupported format "${post.format}".`,
      );
    }
    for (const id of post.productIds) {
      if (!allowedIds.has(id)) {
        throw new TikTokConceptError(
          "invalid_schema",
          "Plan referenced an unknown product.",
        );
      }
    }
    let format: TikTokFormatId;
    try {
      format = coerceFormatForProductCount(
        post.format,
        post.productIds.length,
      );
    } catch {
      throw new TikTokConceptError(
        "invalid_product_count",
        `No TikTok format supports ${post.productIds.length} products.`,
      );
    }

    return {
      ...post,
      format,
      hook: scrubRetailerNamesFromText(post.hook, retailers),
      reason: scrubRetailerNamesFromText(post.reason, retailers),
    };
  });

  const requested = input.requestedPostCount ?? posts.length;
  const trimmed = posts.slice(0, requested);
  if (trimmed.length < PLAN_MIN_PRODUCTS && trimmed.length < requested) {
    // keep whatever valid posts we have if AI returned fewer — still validate min posts via schema already
  }

  return { posts: trimmed };
}

function mapGeminiPlanError(error: unknown): TikTokConceptError {
  if (error instanceof TikTokConceptError) {
    return error;
  }
  if (error instanceof ApiError) {
    return new TikTokConceptError(
      "provider_error",
      "Gemini request failed.",
    );
  }
  return new TikTokConceptError(
    "provider_error",
    "Unable to create content plan. Please try again.",
  );
}
