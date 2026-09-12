import { z } from "zod";
import { TIKTOK_FORMAT_IDS, type TikTokFormatId } from "../tiktok/formats.js";
import {
  DEFAULT_TIKTOK_TONE,
  TIKTOK_TONES,
  type TikTokTone,
} from "../tiktok/types.js";

export const tikTokFormatIdSchema = z.enum(
  TIKTOK_FORMAT_IDS as [TikTokFormatId, ...TikTokFormatId[]],
);

export const tikTokToneSchema = z.enum(
  TIKTOK_TONES as [TikTokTone, ...TikTokTone[]],
);

export const tikTokCreativeConceptSchema = z.object({
  format: tikTokFormatIdSchema,
  hook: z.string().min(1).max(120),
  description: z.string().min(1).max(400),
  cta: z.string().min(1).max(160),
  /**
   * Optional per-product short titles (same order as input products).
   * Sanitized before render; never used raw.
   */
  marketingTitles: z.array(z.string().min(1).max(80)).optional(),
});

export type TikTokCreativeConceptResult = z.infer<
  typeof tikTokCreativeConceptSchema
>;

export const tikTokCreativeConceptJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["format", "hook", "description", "cta"],
  properties: {
    format: {
      type: "string",
      enum: [...TIKTOK_FORMAT_IDS],
      description: "Chosen TikTok content format id",
    },
    hook: {
      type: "string",
      description: "Short attention-grabbing hook for the first slide",
    },
    description: {
      type: "string",
      description: "One short creative description of the concept",
    },
    cta: {
      type: "string",
      description: "Call to action for the final slide",
    },
    marketingTitles: {
      type: "array",
      items: { type: "string" },
      description:
        "Optional short social titles for each product in order (3–7 words, no seller names, no raw SHEIN titles)",
    },
  },
} as const;

export const tikTokProductInputSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().nullable().optional(),
  sizes: z.array(z.string()).nullish().transform((v) => v ?? []),
  colors: z.array(z.string()).nullish().transform((v) => v ?? []),
  primaryImage: z.string().nullable().optional(),
  images: z.array(z.string()).nullish().transform((v) => v ?? []),
});

export const tikTokRecentConceptSchema = z.object({
  id: z.string().optional(),
  format: tikTokFormatIdSchema,
  hook: z.string(),
  description: z.string(),
  createdAt: z.string().optional(),
});

export const tikTokConceptGenerateInputSchema = z.object({
  products: z.array(tikTokProductInputSchema).min(1).max(8),
  /** null / "ai_choose" → AI picks format */
  formatPreference: z
    .union([tikTokFormatIdSchema, z.literal("ai_choose")])
    .optional()
    .default("ai_choose"),
  recentFormats: z.array(tikTokFormatIdSchema).optional().default([]),
  recentConcepts: z.array(tikTokRecentConceptSchema).optional().default([]),
  tone: tikTokToneSchema.optional().default(DEFAULT_TIKTOK_TONE),
});

export type TikTokConceptGenerateInput = {
  products: Array<{
    id: string;
    name: string;
    category?: string | null;
    sizes?: string[];
    colors?: string[];
    primaryImage?: string | null;
    images?: string[];
  }>;
  formatPreference?: TikTokFormatId | "ai_choose";
  recentFormats?: TikTokFormatId[];
  recentConcepts?: Array<{
    id?: string;
    format: TikTokFormatId;
    hook: string;
    description: string;
    createdAt?: string;
  }>;
  tone?: TikTokTone;
};
