/**
 * Reusable SHEIN product title normalization (V0.12.2).
 * Not TikTok-specific — safe to reuse for dashboard/Telegram/Instagram later.
 */

/** Fashion / product descriptors that must never be stripped as "retailers". */
export const FASHION_DESCRIPTOR_WORDS = new Set(
  [
    "black",
    "white",
    "pink",
    "red",
    "blue",
    "green",
    "beige",
    "brown",
    "grey",
    "gray",
    "purple",
    "orange",
    "yellow",
    "navy",
    "ivory",
    "cream",
    "khaki",
    "elegant",
    "casual",
    "denim",
    "oversized",
    "floral",
    "solid",
    "striped",
    "printed",
    "vintage",
    "modern",
    "classic",
    "sexy",
    "cute",
    "chic",
    "boho",
    "knit",
    "knitted",
    "ribbed",
    "linen",
    "cotton",
    "silk",
    "satin",
    "lace",
    "velvet",
    "leather",
    "women",
    "womens",
    "woman",
    "women's",
    "ladies",
    "lady",
    "dress",
    "dresses",
    "top",
    "tops",
    "skirt",
    "skirts",
    "jeans",
    "jacket",
    "coat",
    "bag",
    "bags",
    "shoe",
    "shoes",
    "heel",
    "heels",
    "crop",
    "cropped",
    "maxi",
    "mini",
    "midi",
    "long",
    "short",
    "slim",
    "loose",
    "fitted",
    "high",
    "low",
    "waist",
    "sleeve",
    "sleeves",
    "sleeveless",
    "vneck",
    "crew",
    "round",
    "neck",
    "new",
    "hot",
    "sale",
    "summer",
    "winter",
    "spring",
    "autumn",
    "fall",
    "party",
    "office",
    "daily",
    "set",
    "suit",
    "size",
    "sizes",
    "color",
    "colors",
    "colour",
    "colours",
    "fashion",
    "shoulder",
    "crossbody",
    "clutch",
    "tote",
    "streetwear",
    "y2k",
    "bodycon",
    "a-line",
    "aline",
    "wrap",
    "button",
    "zipper",
    "pocket",
    "pockets",
    "plaid",
    "check",
    "checked",
    "leopard",
    "mesh",
    "sheer",
    "off",
    "shoulder",
    "one",
    "piece",
    "two",
    "piece",
    "plus",
  ].map((w) => w.toLowerCase()),
);

const MULTI_WORD_FASHION = [
  "long sleeve",
  "short sleeve",
  "high waist",
  "low waist",
  "off shoulder",
  "v neck",
  "crew neck",
  "one piece",
  "two piece",
  "a line",
];

export type CleanProductForAi = {
  id: string;
  cleanName: string;
  category: string | null;
  sizes: string[];
  colors: string[];
  /** Fashion-relevant attributes derived from title/product attrs (no seller names). */
  attributes: string[];
};

/**
 * Normalize a raw SHEIN product title into a fashion-focused string.
 * Removes storefront/seller prefixes and brand patterns without a giant blacklist.
 */
export function normalizeProductTitle(title: string): string {
  let text = title.trim();
  if (!text) {
    return "";
  }

  // Explicit brand patterns
  text = text.replace(/^(brand|by)\s*:\s*/i, "");
  text = text.replace(/^(brand|by)\s+/i, "");

  // "SELLER - rest" / "SELLER: rest" / "SELLER – rest"
  text = text.replace(
    /^([A-Za-z][A-Za-z0-9']{3,})\s*[-–—:|]\s+/,
    (full, token: string) =>
      isLikelyRetailerToken(token) ? "" : full,
  );

  // Strip one or more leading retailer-like tokens
  let changed = true;
  while (changed) {
    changed = false;
    const match = text.match(/^([A-Za-z][A-Za-z0-9']+)\s+/);
    if (!match) {
      break;
    }
    const token = match[1];
    if (isLikelyRetailerToken(token)) {
      text = text.slice(match[0].length).trim();
      changed = true;
      continue;
    }
    break;
  }

  // Collapse whitespace / leftover punctuation
  text = text
    .replace(/^[-–—:,|]+\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return text.length > 0 ? text : title.trim();
}

/**
 * Build the structured product payload sent to TikTok (and future) AI providers.
 * Raw SHEIN titles are normalized; seller metadata is not included.
 */
export function buildCleanProductForAi(product: {
  id: string;
  name: string;
  category?: string | null;
  sizes?: string[];
  colors?: string[];
  attributes?: string[];
}): CleanProductForAi {
  const cleanName = toCleanFashionName(
    normalizeProductTitle(product.name),
    product.category ?? null,
  );
  const fromTitle = extractFashionAttributes(cleanName);
  const fromAttrs = (product.attributes ?? [])
    .map((a) => a.trim())
    .filter((a) => a.length > 0 && !isLikelyRetailerToken(a.split(/\s+/)[0] ?? a));

  const attributes = uniquePreserve([
    ...fromTitle,
    ...fromAttrs.filter((a) => isFashionAttribute(a)),
  ]).slice(0, 12);

  return {
    id: product.id,
    cleanName,
    category: product.category ?? null,
    sizes: [...(product.sizes ?? [])],
    colors: [...(product.colors ?? [])],
    attributes,
  };
}

export function isLikelyRetailerToken(token: string): boolean {
  const cleaned = token.replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, "");
  if (!cleaned || cleaned.length < 4) {
    return false;
  }
  const lower = cleaned.toLowerCase().replace(/'/g, "");
  if (FASHION_DESCRIPTOR_WORDS.has(lower) || FASHION_DESCRIPTOR_WORDS.has(cleaned.toLowerCase())) {
    return false;
  }
  // Multi-word fashion handled elsewhere; single common short words
  if (["and", "the", "with", "for", "from"].includes(lower)) {
    return false;
  }

  // ALL CAPS storefront-style (RAFFERIZA, FIRERIE)
  if (cleaned.length >= 5 && /^[A-Z]{5,}$/.test(cleaned)) {
    return true;
  }

  // Title Case / Pascal coined brand (Rafferiza, FireRie)
  if (
    cleaned.length >= 5 &&
    /^[A-Z][a-zA-Z']+$/.test(cleaned) &&
    !FASHION_DESCRIPTOR_WORDS.has(lower)
  ) {
    // Prefer tokens that look invented: mixed case brand OR uncommon word
    // Exclude if it's a known fashion descriptor already checked
    return true;
  }

  return false;
}

/**
 * Prefer a concise fashion phrase; optionally drop redundant category word at end.
 */
function toCleanFashionName(normalized: string, category: string | null): string {
  let text = normalized.trim();
  if (!text) {
    return category ? String(category) : "";
  }

  // Soften ALL CAPS leftover words (not retailers — already stripped)
  text = text
    .split(/\s+/)
    .map((word) => {
      if (/^[A-Z]{2,}$/.test(word) && !isLikelyRetailerToken(word)) {
        // Keep acronyms short; otherwise title-case
        if (word.length <= 3) {
          return word;
        }
        return word.charAt(0) + word.slice(1).toLowerCase();
      }
      return word;
    })
    .join(" ");

  // If category is known and title ends with it, keep natural phrasing
  return text.replace(/\s{2,}/g, " ").trim();
}

function extractFashionAttributes(cleanName: string): string[] {
  const lower = cleanName.toLowerCase();
  const found: string[] = [];
  for (const phrase of MULTI_WORD_FASHION) {
    if (lower.includes(phrase)) {
      found.push(titleCaseWords(phrase));
    }
  }
  for (const token of cleanName.split(/\s+/)) {
    const bare = token.replace(/[^A-Za-z'-]/g, "");
    if (!bare) {
      continue;
    }
    if (FASHION_DESCRIPTOR_WORDS.has(bare.toLowerCase())) {
      found.push(bare);
    }
  }
  return uniquePreserve(found);
}

function isFashionAttribute(value: string): boolean {
  const tokens = value.toLowerCase().split(/\s+/);
  return tokens.some((t) => FASHION_DESCRIPTOR_WORDS.has(t.replace(/[^a-z']/g, "")));
}

function titleCaseWords(value: string): string {
  return value
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function uniquePreserve(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(value);
  }
  return out;
}
