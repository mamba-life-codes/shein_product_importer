import type { TikTokFormatId } from "./formats.js";
import type { TikTokContent } from "./types.js";

export type TikTokProductUsageWarning = {
  productId: string;
  productName: string;
  previousContentId: string;
  previousFormat: TikTokFormatId;
  previousCreatedAt: string;
  previousHook: string;
};

export type TikTokRecentConceptSummary = {
  id: string;
  format: TikTokFormatId;
  hook: string;
  description: string;
  createdAt: string;
};

const DEFAULT_WITHIN_DAYS = 30;

/**
 * Informational only — does not block generation.
 * Returns the most recent prior content per overlapping product.
 */
export function findRecentProductUsage(
  contents: TikTokContent[],
  productIds: string[],
  options?: {
    withinDays?: number;
    excludeContentId?: string;
    now?: Date;
  },
): TikTokProductUsageWarning[] {
  const withinDays = options?.withinDays ?? DEFAULT_WITHIN_DAYS;
  const now = options?.now ?? new Date();
  const cutoff = now.getTime() - withinDays * 24 * 60 * 60 * 1000;
  const wanted = new Set(productIds);
  if (wanted.size === 0) {
    return [];
  }

  const sorted = [...contents]
    .filter((c) => c.id !== options?.excludeContentId)
    .filter((c) => c.status !== "archived")
    .filter((c) => new Date(c.createdAt).getTime() >= cutoff)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const warnings: TikTokProductUsageWarning[] = [];
  const seenProducts = new Set<string>();

  for (const content of sorted) {
    for (const product of content.products) {
      if (!wanted.has(product.id) || seenProducts.has(product.id)) {
        continue;
      }
      seenProducts.add(product.id);
      warnings.push({
        productId: product.id,
        productName: product.name,
        previousContentId: content.id,
        previousFormat: content.format,
        previousCreatedAt: content.createdAt,
        previousHook: content.hook,
      });
    }
    // Also match by productIds if snapshot missing the product entry
    for (const productId of content.productIds) {
      if (!wanted.has(productId) || seenProducts.has(productId)) {
        continue;
      }
      seenProducts.add(productId);
      warnings.push({
        productId,
        productName: productId,
        previousContentId: content.id,
        previousFormat: content.format,
        previousCreatedAt: content.createdAt,
        previousHook: content.hook,
      });
    }
  }

  return warnings;
}

export function summarizeRecentConcepts(
  contents: TikTokContent[],
  limit = 8,
): TikTokRecentConceptSummary[] {
  return [...contents]
    .filter((c) => c.status !== "archived")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map((c) => ({
      id: c.id,
      format: c.format,
      hook: c.hook,
      description: c.description,
      createdAt: c.createdAt,
    }));
}
