import { z } from "zod";
import type { CategoryConfig } from "../settings/defaults.js";
import { DEFAULT_CATEGORIES } from "../settings/defaults.js";

export function createClassificationResultSchema(
  allowedCategoryNames: string[],
) {
  const allowed = new Set(allowedCategoryNames);
  return z.object({
    category: z
      .string()
      .min(1)
      .refine((value) => allowed.has(value), {
        message: "Category must be one of the enabled categories",
      }),
    confidence: z.number().min(0).max(1),
    reason: z.string().min(1).max(500),
  });
}

/** Default schema using default enabled category display names. */
export const classificationResultSchema = createClassificationResultSchema(
  DEFAULT_CATEGORIES.filter((c) => c.enabled).map((c) => c.name),
);

export type ClassificationResult = {
  /** Stable category id. */
  category: string;
  confidence: number;
  reason: string;
};

export const classifyProductInputSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  attributes: z.array(z.string()).default([]),
  sizes: z.array(z.string()).default([]),
  colors: z.array(z.string()).default([]),
  primaryImage: z.string().nullable().optional(),
  images: z.array(z.string()).optional(),
});

export type ClassifyProductInput = z.infer<typeof classifyProductInputSchema>;

export function buildClassificationResponseJsonSchema(
  enabledCategories: CategoryConfig[],
) {
  const names = enabledCategories.map((c) => c.name);
  return {
    type: "object",
    additionalProperties: false,
    required: ["category", "confidence", "reason"],
    properties: {
      category: {
        type: "string",
        enum: names,
        description: "Exactly one allowed product category name",
      },
      confidence: {
        type: "number",
        minimum: 0,
        maximum: 1,
        description: "Confidence from 0 to 1",
      },
      reason: {
        type: "string",
        description: "Short explanation for the category choice",
      },
    },
  } as const;
}

/**
 * @deprecated Prefer buildClassificationResponseJsonSchema(enabled).
 */
export const classificationResponseJsonSchema =
  buildClassificationResponseJsonSchema(
    DEFAULT_CATEGORIES.filter((c) => c.enabled),
  );
