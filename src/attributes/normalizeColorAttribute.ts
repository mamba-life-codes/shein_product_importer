/**
 * Conservative color detection for SHEIN cart-share attribute tokens.
 *
 * Only classifies when the entire token is a known color phrase.
 * Does not extract colors embedded in product labels
 * (e.g. "Cowboy Hat Ring Box-red").
 */

type ColorEntry = { match: string; display: string };

/** Longer phrases listed before shorter ones that share words. */
const COLOR_ENTRIES: ColorEntry[] = [
  { match: "black and white", display: "Black And White" },
  { match: "baby pink", display: "Baby Pink" },
  { match: "light yellow", display: "Light Yellow" },
  { match: "dark grey", display: "Dark Grey" },
  { match: "dark gray", display: "Dark Grey" },
  { match: "navy blue", display: "Navy Blue" },
  { match: "coffee brown", display: "Coffee Brown" },
  { match: "red violet", display: "Red Violet" },
  { match: "multicolor", display: "Multicolor" },
  { match: "multi-color", display: "Multicolor" },
  { match: "apricot", display: "Apricot" },
  { match: "beige", display: "Beige" },
  { match: "black", display: "Black" },
  { match: "blue", display: "Blue" },
  { match: "brown", display: "Brown" },
  { match: "burgundy", display: "Burgundy" },
  { match: "clear", display: "Clear" },
  { match: "coffee", display: "Coffee" },
  { match: "gold", display: "Gold" },
  { match: "gray", display: "Grey" },
  { match: "green", display: "Green" },
  { match: "grey", display: "Grey" },
  { match: "khaki", display: "Khaki" },
  { match: "navy", display: "Navy" },
  { match: "orange", display: "Orange" },
  { match: "pink", display: "Pink" },
  { match: "purple", display: "Purple" },
  { match: "red", display: "Red" },
  { match: "silver", display: "Silver" },
  { match: "white", display: "White" },
  { match: "yellow", display: "Yellow" },
  { match: "walnut", display: "Walnut" },
];

const COLOR_LOOKUP = new Map(
  COLOR_ENTRIES.map((entry) => [entry.match, entry.display]),
);

/**
 * If `value` is clearly a standalone color token, return a normalized form.
 * Otherwise return null.
 */
export function normalizeColorAttribute(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  // Reject pack counts / codes that merely contain a color word.
  if (/[0-9]/.test(trimmed)) {
    return null;
  }
  if (/[()]/.test(trimmed)) {
    return null;
  }
  // Hyphenated product labels like "Cowboy Hat Ring Box-red"
  if (trimmed.includes("-") && !/^multi-color$/i.test(trimmed)) {
    return null;
  }

  const key = trimmed.toLowerCase().replace(/\s+/g, " ");
  return COLOR_LOOKUP.get(key) ?? null;
}
