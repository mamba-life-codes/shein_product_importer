import type { SheinVariant } from "../types/Product.js";
import { normalizeColorAttribute } from "./normalizeColorAttribute.js";
import { normalizeSizeAttribute } from "./normalizeSizeAttribute.js";

export type SocialAttributes = {
  sizes: string[];
  colors: string[];
};

/**
 * Aggregate confidently identified sizes/colors from all variants.
 * Preserves first-seen order; does not invent values.
 */
export function aggregateSocialAttributes(
  variants: SheinVariant[],
): SocialAttributes {
  const sizes: string[] = [];
  const colors: string[] = [];
  const seenSizes = new Set<string>();
  const seenColors = new Set<string>();

  for (const variant of variants) {
    for (const attr of variant.attributes) {
      const size = normalizeSizeAttribute(attr);
      if (size && !seenSizes.has(size)) {
        seenSizes.add(size);
        sizes.push(size);
      }

      const color = normalizeColorAttribute(attr);
      if (color && !seenColors.has(color)) {
        seenColors.add(color);
        colors.push(color);
      }
    }
  }

  return { sizes, colors };
}
