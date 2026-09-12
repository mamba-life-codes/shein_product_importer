import { z } from "zod";
import { selectOriginalProductImages } from "../media/selectOriginalProductImages.js";

export const INSTAGRAM_CAPTION_MAX = 2200;
export const INSTAGRAM_MAX_CAROUSEL_IMAGES = 10;

export const instagramPublishProductSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  primaryImage: z.string().nullable().optional(),
  images: z.array(z.string()).optional().default([]),
});

export const instagramPublishRequestSchema = z.object({
  product: instagramPublishProductSchema,
  approvalStatus: z.enum(["pending", "approved", "rejected"]),
  /** Exact caption to publish — edited text must be preserved. */
  caption: z.string().trim().min(1).max(INSTAGRAM_CAPTION_MAX),
});

export type InstagramPublishRequest = z.infer<
  typeof instagramPublishRequestSchema
>;

/**
 * Select image URLs for Instagram publishing (original/source URLs).
 * Prefer getPublishableProductImages at publish-time for cached assets.
 */
export function selectInstagramImages(product: {
  primaryImage?: string | null;
  images?: string[];
}): string[] {
  return selectOriginalProductImages(product, INSTAGRAM_MAX_CAROUSEL_IMAGES);
}
