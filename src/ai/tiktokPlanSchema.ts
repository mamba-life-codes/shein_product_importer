import { z } from "zod";
import { TIKTOK_FORMAT_IDS, type TikTokFormatId } from "../tiktok/formats.js";
import {
  PLAN_DEFAULT_POSTS,
  PLAN_MAX_POSTS,
  PLAN_MAX_PRODUCTS,
  PLAN_MIN_POSTS,
  PLAN_MIN_PRODUCTS,
} from "../tiktok/planTypes.js";

export const tikTokPlanFormatSchema = z.enum(
  TIKTOK_FORMAT_IDS as [TikTokFormatId, ...TikTokFormatId[]],
);

export const tikTokPlanPostSchema = z.object({
  format: tikTokPlanFormatSchema,
  productIds: z.array(z.string().min(1)).min(1).max(8),
  hook: z.string().min(1).max(120),
  reason: z.string().min(1).max(300),
});

export const tikTokPlanResultSchema = z.object({
  posts: z
    .array(tikTokPlanPostSchema)
    .min(PLAN_MIN_POSTS)
    .max(PLAN_MAX_POSTS),
});

export type TikTokPlanResult = z.infer<typeof tikTokPlanResultSchema>;

export const tikTokPlanResultJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["posts"],
  properties: {
    posts: {
      type: "array",
      minItems: PLAN_MIN_POSTS,
      maxItems: PLAN_MAX_POSTS,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["format", "productIds", "hook", "reason"],
        properties: {
          format: {
            type: "string",
            enum: [...TIKTOK_FORMAT_IDS],
          },
          productIds: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
            maxItems: 8,
          },
          hook: { type: "string" },
          reason: { type: "string" },
        },
      },
    },
  },
} as const;

export const tikTokPlanGenerateInputSchema = z.object({
  products: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        category: z.string().nullable().optional(),
        sizes: z.array(z.string()).optional().default([]),
        colors: z.array(z.string()).optional().default([]),
        primaryImage: z.string().nullable().optional(),
        images: z.array(z.string()).optional().default([]),
      }),
    )
    .min(PLAN_MIN_PRODUCTS)
    .max(PLAN_MAX_PRODUCTS),
  requestedPostCount: z
    .number()
    .int()
    .min(PLAN_MIN_POSTS)
    .max(PLAN_MAX_POSTS)
    .optional()
    .default(PLAN_DEFAULT_POSTS),
  recentFormats: z.array(tikTokPlanFormatSchema).optional().default([]),
  recentConcepts: z
    .array(
      z.object({
        format: tikTokPlanFormatSchema,
        hook: z.string(),
        description: z.string(),
      }),
    )
    .optional()
    .default([]),
  recentProductUsage: z
    .array(
      z.object({
        productId: z.string(),
        previousFormat: tikTokPlanFormatSchema,
        previousCreatedAt: z.string(),
      }),
    )
    .optional()
    .default([]),
});

export type TikTokPlanGenerateInput = {
  products: Array<{
    id: string;
    name: string;
    category?: string | null;
    sizes?: string[];
    colors?: string[];
    primaryImage?: string | null;
    images?: string[];
  }>;
  requestedPostCount?: number;
  recentFormats?: TikTokFormatId[];
  recentConcepts?: Array<{
    format: TikTokFormatId;
    hook: string;
    description: string;
  }>;
  recentProductUsage?: Array<{
    productId: string;
    previousFormat: TikTokFormatId;
    previousCreatedAt: string;
  }>;
};
