import { z } from "zod";

/**
 * AI marketing copy only (V0.10).
 * Application assembles the final Telegram caption via SocialPostBuilder.
 */
export const marketingDescriptionSchema = z.object({
  description: z.string().min(1).max(500),
});

export type MarketingDescriptionResult = z.infer<
  typeof marketingDescriptionSchema
>;

/** JSON Schema for Gemini / Ollama structured output. */
export const marketingDescriptionJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["description"],
  properties: {
    description: {
      type: "string",
      description:
        "1–2 short attractive fashion marketing lines for a women's social-commerce post. No prices, contacts, sizes list, or fake claims.",
    },
  },
} as const;

/**
 * API / UI still use title + body + caption.
 * caption is the fully assembled Telegram post (not raw AI output).
 */
export const contentGenerationResultSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(2000),
  caption: z.string().min(1).max(4000),
});

export type ContentGenerationResult = z.infer<
  typeof contentGenerationResultSchema
>;

export const generateContentInputSchema = z.object({
  id: z.coerce.string().min(1),
  name: z.string().min(1),
  /** Display category name for customer-facing copy (optional). */
  category: z.string().optional().nullable(),
  attributes: z.array(z.string()).nullish().transform((v) => v ?? []),
  sizes: z.array(z.string()).nullish().transform((v) => v ?? []),
  colors: z.array(z.string()).nullish().transform((v) => v ?? []),
  primaryImage: z.string().nullable().optional(),
  images: z.array(z.string()).nullish().transform((v) => v ?? []),
});

export type GenerateContentInput = z.infer<typeof generateContentInputSchema>;

/**
 * @deprecated Prefer marketingDescriptionJsonSchema for AI providers.
 * Kept for older tests/docs that reference the full post schema name.
 */
export const contentResponseJsonSchema = marketingDescriptionJsonSchema;
