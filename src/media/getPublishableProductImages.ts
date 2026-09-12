import type { ProductMediaAssetRepository } from "../repositories/productMediaTypes.js";
import { selectOriginalProductImages } from "./selectOriginalProductImages.js";

/**
 * Shared helper for Telegram/Instagram (and future destinations).
 * Priority: cached/ready assets → original source URLs.
 */
export async function getPublishableProductImages(input: {
  product: {
    id: string;
    primaryImage?: string | null;
    images?: string[];
  };
  mediaRepo: ProductMediaAssetRepository;
  max?: number;
}): Promise<string[]> {
  const max = input.max ?? 10;
  const ready = await input.mediaRepo.listReadyByProductId(input.product.id);
  const cached = ready
    .map((a) => a.publicUrl)
    .filter((url): url is string => typeof url === "string" && url.length > 0);

  if (cached.length > 0) {
    return dedupePreserveOrder(cached).slice(0, max);
  }

  return selectOriginalProductImages(input.product, max);
}

function dedupePreserveOrder(urls: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const url of urls) {
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

/** Prefer socialContent.body as the shared marketing description (no extra AI). */
export function getMarketingDescription(product: {
  socialContent?: { body?: string | null } | null;
  generatedContent?: { body?: string | null } | null;
}): string | null {
  const body =
    product.socialContent?.body?.trim() ||
    product.generatedContent?.body?.trim() ||
    "";
  return body || null;
}
