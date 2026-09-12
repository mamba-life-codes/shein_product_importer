/**
 * Conservative size detection for SHEIN cart-share attribute tokens.
 * Uncertain values return null — never invent sizes.
 */

const LETTER_SIZES = new Set([
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "XXXL",
  "XXXXL",
  "0XL",
  "1XL",
  "2XL",
  "3XL",
  "4XL",
  "5XL",
]);

const ONE_SIZE_PATTERN =
  /^(one[\s_-]?size|one\s+size\s+fits\s+all|osfa|os)$/i;

/** Youth / age sizes like 13Y observed in SHEIN apparel attrs. */
const YOUTH_SIZE_PATTERN = /^\d{1,2}Y$/i;

/**
 * If `value` is clearly a size token, return a normalized display form.
 * Otherwise return null.
 */
export function normalizeSizeAttribute(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  if (ONE_SIZE_PATTERN.test(trimmed)) {
    return "One Size";
  }

  const upper = trimmed.toUpperCase();
  if (LETTER_SIZES.has(upper)) {
    return upper;
  }

  if (YOUTH_SIZE_PATTERN.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  return null;
}
