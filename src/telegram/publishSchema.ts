import { z } from "zod";
import { selectOriginalProductImages } from "../media/selectOriginalProductImages.js";
import { normalizeImageUrl } from "../media/normalizeImageUrl.js";

export const telegramPublishProductSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  calculatedPrice: z.number().finite().nonnegative().nullable().optional(),
  landedCost: z.number().finite().nonnegative().nullable().optional(),
  sellingPrice: z.number().finite().nonnegative().nullable().optional(),
  currency: z.string().optional().nullable(),
  sizes: z.array(z.string()).default([]),
  colors: z.array(z.string()).default([]),
  primaryImage: z.string().nullable().optional(),
  images: z.array(z.string()).optional().default([]),
});

export const telegramPublishRequestSchema = z.object({
  product: telegramPublishProductSchema,
  approvalStatus: z.enum(["pending", "approved", "rejected"]),
  /** Exact caption to publish — edited text must be preserved. Max 1024 for Telegram photo captions. */
  caption: z.string().trim().min(1).max(1024),
});

export type TelegramPublishRequest = z.infer<
  typeof telegramPublishRequestSchema
>;

/** Telegram media groups accept at most 10 photos. */
export const TELEGRAM_MAX_MEDIA_GROUP_IMAGES = 10;

/** Pick primaryImage, else images[0], normalize protocol-relative URLs. */
export function resolvePublishImageUrl(product: {
  primaryImage?: string | null;
  images?: string[];
}): string | null {
  const candidates = [
    product.primaryImage,
    ...(product.images ?? []),
  ].filter(
    (value): value is string =>
      typeof value === "string" && value.trim().length > 0,
  );

  for (const raw of candidates) {
    const normalized = normalizeImageUrl(raw.trim());
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

/**
 * Select image URLs for Telegram publishing (original/source URLs).
 * Prefer getPublishableProductImages at publish-time for cached assets.
 */
export function selectTelegramImages(product: {
  primaryImage?: string | null;
  images?: string[];
}): string[] {
  return selectOriginalProductImages(product, TELEGRAM_MAX_MEDIA_GROUP_IMAGES);
}

export { normalizeImageUrl };
