import { normalizeImageUrl } from "./normalizeImageUrl.js";

/**
 * Original product CDN/source URLs (order preserved, deduped).
 * Used as fallback when cached media is unavailable.
 */
export function selectOriginalProductImages(
  product: {
    primaryImage?: string | null;
    images?: string[];
  },
  max = 10,
): string[] {
  const fromImages = (product.images ?? [])
    .filter(
      (value): value is string =>
        typeof value === "string" && value.trim().length > 0,
    )
    .map((value) => normalizeImageUrl(value.trim()))
    .filter((value): value is string => value !== null);

  let candidates: string[];
  if (fromImages.length > 0) {
    candidates = fromImages;
  } else {
    const primary =
      typeof product.primaryImage === "string" && product.primaryImage.trim()
        ? normalizeImageUrl(product.primaryImage.trim())
        : null;
    candidates = primary ? [primary] : [];
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const url of candidates) {
    if (seen.has(url)) {
      continue;
    }
    seen.add(url);
    unique.push(url);
  }

  return unique.slice(0, Math.max(0, max));
}
