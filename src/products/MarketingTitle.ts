import {
  buildCleanProductForAi,
  FASHION_DESCRIPTOR_WORDS,
  isLikelyRetailerToken,
  normalizeProductTitle,
} from "./ProductTitleNormalizer.js";
import {
  collectRetailerTokensFromProducts,
  scrubRetailerNamesFromText,
} from "../tiktok/retailerProtection.js";

export const MARKETING_TITLE_MAX_CHARS = 45;
export const MARKETING_TITLE_MAX_WORDS = 7;

/** Words that are valid fashion terms but usually bloat social titles. */
const TITLE_FILLER = new Set(
  [
    "women",
    "womens",
    "woman",
    "women's",
    "ladies",
    "lady",
    "solid",
    "color",
    "colour",
    "colors",
    "colours",
    "summer",
    "winter",
    "spring",
    "autumn",
    "fall",
    "party",
    "wear",
    "fashion",
    "new",
    "hot",
    "sale",
    "daily",
    "office",
    "shein",
  ].map((w) => w.toLowerCase()),
);

const STYLE_PRIORITY = [
  "elegant",
  "casual",
  "oversized",
  "floral",
  "classic",
  "chic",
  "minimalist",
  "ribbed",
  "bodycon",
];

const MATERIAL_PRIORITY = [
  "denim",
  "knit",
  "knitted",
  "satin",
  "silk",
  "lace",
  "linen",
  "cotton",
  "leather",
  "velvet",
];

const SILHOUETTE_PRIORITY = [
  "mini",
  "midi",
  "maxi",
  "wide-leg",
  "wideleg",
  "cropped",
  "crop",
  "long-sleeve",
  "short-sleeve",
  "sleeveless",
  "crossbody",
  "shoulder",
  "tote",
  "clutch",
];

export type MarketingTitleProductContext = {
  id?: string;
  name: string;
  category?: string | null;
  colors?: string[];
  sizes?: string[];
  attributes?: string[];
};

/**
 * Resolve the social-safe title used on TikTok slides.
 * Never returns the raw SHEIN product.name.
 */
export function resolveMarketingTitle(
  product: MarketingTitleProductContext,
  aiSuggested?: string | null,
): string {
  if (aiSuggested && aiSuggested.trim()) {
    const sanitized = sanitizeMarketingTitle(aiSuggested, product);
    if (isAcceptableMarketingTitle(sanitized, product)) {
      return sanitized;
    }
  }
  return buildFallbackMarketingTitle(product);
}

/**
 * Deterministic short marketing title from structured/clean product data.
 */
export function buildFallbackMarketingTitle(
  product: MarketingTitleProductContext,
): string {
  const clean = buildCleanProductForAi({
    id: product.id ?? "x",
    name: product.name,
    category: product.category ?? null,
    sizes: product.sizes ?? [],
    colors: product.colors ?? [],
    attributes: product.attributes ?? [],
  });

  // Prefer an already-short clean name (preserve good titles)
  const fromCleanName = sanitizeMarketingTitle(clean.cleanName, product);
  const cleanWords = fromCleanName.split(/\s+/).filter(Boolean).length;
  if (
    isAcceptableMarketingTitle(fromCleanName, product) &&
    cleanWords >= 2 &&
    cleanWords <= 5 &&
    fromCleanName.length <= 40
  ) {
    return fromCleanName;
  }

  const pool = uniqueLower([
    ...clean.attributes,
    ...tokenize(clean.cleanName),
    ...(clean.colors ?? []),
  ]);

  const style = pickFirst(pool, STYLE_PRIORITY);
  const material = pickFirst(pool, MATERIAL_PRIORITY);
  const silhouette = pickFirst(pool, SILHOUETTE_PRIORITY);
  const sleeve = detectSleeve(clean.cleanName);
  const color = pickUsefulColor(pool, clean.colors ?? []);

  const categoryNoun =
    categoryToNoun(clean.category) ??
    pickCategoryNounFromPool(pool) ??
    "Piece";

  const parts: string[] = [];
  if (style) {
    parts.push(titleCase(style));
  }
  if (color && color !== style && color !== material) {
    parts.push(titleCase(color));
  }
  if (material && material !== style) {
    parts.push(titleCase(material));
  }
  // Prefer silhouette (Mini/Midi/…) over sleeve detail for short social titles
  const usedSilhouette = Boolean(
    silhouette &&
      !parts.map((p) => p.toLowerCase()).includes(silhouette),
  );
  if (usedSilhouette) {
    parts.push(titleCase(silhouette!.replace("wideleg", "Wide-Leg")));
  } else if (sleeve) {
    parts.push(sleeve);
  }

  const nounLower = categoryNoun.toLowerCase();
  if (!parts.some((p) => p.toLowerCase() === nounLower)) {
    parts.push(categoryNoun);
  }

  let title = parts.join(" ").replace(/\s+/g, " ").trim();
  title = sanitizeMarketingTitle(title, product);

  if (!isAcceptableMarketingTitle(title, product)) {
    title = sanitizeMarketingTitle(categoryNoun, product);
  }
  if (!title) {
    title = "Fashion Piece";
  }
  return truncateWords(title, MARKETING_TITLE_MAX_CHARS, MARKETING_TITLE_MAX_WORDS);
}

/**
 * Final deterministic validation/sanitization for any marketing title.
 */
export function sanitizeMarketingTitle(
  title: string,
  product: MarketingTitleProductContext,
): string {
  let next = title.trim();
  if (!next) {
    return "";
  }

  // Strip explicit brand/by prefixes
  next = next.replace(/^(brand|by)\s*:?\s*/i, "");

  const retailers = collectRetailerTokensFromProducts([
    { name: product.name },
    { name: title },
  ]);
  next = scrubRetailerNamesFromText(next, retailers);

  // Also strip tokens that look like retailers even if not extracted from name
  next = next
    .split(/\s+/)
    .filter((token) => {
      const bare = token.replace(/[^A-Za-z'-]/g, "");
      if (!bare) {
        return false;
      }
      if (/shein/i.test(bare)) {
        return false;
      }
      if (isLikelyRetailerToken(bare) && !FASHION_DESCRIPTOR_WORDS.has(bare.toLowerCase())) {
        return false;
      }
      return true;
    })
    .join(" ");

  // Remove SKU-like / URL / ids
  next = next.replace(/https?:\/\/\S+/gi, "");
  next = next.replace(/\b[A-Z0-9]{6,}\b/g, (m) =>
    FASHION_DESCRIPTOR_WORDS.has(m.toLowerCase()) ? m : "",
  );
  next = next.replace(/\b(sku|id)[:#]?\s*[A-Za-z0-9_-]+\b/gi, "");

  // Drop filler words that inflate SEO titles
  next = next
    .split(/\s+/)
    .filter((token) => {
      const lower = token.toLowerCase().replace(/[^a-z']/g, "");
      if (!lower) {
        return false;
      }
      if (TITLE_FILLER.has(lower)) {
        return false;
      }
      return true;
    })
    .join(" ");

  next = next
    .replace(/[|•·]+/g, " ")
    .replace(/[^\w\s'-]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Collapse hyphenated sleeve forms
  next = next.replace(/\blong\s+sleeve\b/gi, "Long-Sleeve");
  next = next.replace(/\bshort\s+sleeve\b/gi, "Short-Sleeve");
  next = next.replace(/\bwide\s+leg\b/gi, "Wide-Leg");

  next = truncateWords(next, MARKETING_TITLE_MAX_CHARS, MARKETING_TITLE_MAX_WORDS);

  // Title-case for display
  next = next
    .split(/\s+/)
    .map((w) => {
      if (/^(Long-Sleeve|Short-Sleeve|Wide-Leg|Y2K)$/i.test(w)) {
        return w
          .split("-")
          .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
          .join("-")
          .replace(/^Y2k$/i, "Y2K");
      }
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ")
    .trim();

  return next;
}

export function isAcceptableMarketingTitle(
  title: string,
  product: MarketingTitleProductContext,
): boolean {
  if (!title || title.length < 3 || title.length > MARKETING_TITLE_MAX_CHARS) {
    return false;
  }
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > MARKETING_TITLE_MAX_WORDS) {
    return false;
  }
  const lower = title.toLowerCase();
  if (lower.includes("shein")) {
    return false;
  }
  const retailers = collectRetailerTokensFromProducts([{ name: product.name }]);
  for (const r of retailers) {
    if (new RegExp(`\\b${escapeRegExp(r)}\\b`, "i").test(title)) {
      return false;
    }
  }
  // Reject verbatim copy of unsafe/long raw SHEIN titles only
  if (title.trim().toLowerCase() === product.name.trim().toLowerCase()) {
    const rawUnsafe =
      product.name.length > MARKETING_TITLE_MAX_CHARS ||
      /shein/i.test(product.name) ||
      retailers.length > 0 ||
      product.name.split(/\s+/).filter(Boolean).length > MARKETING_TITLE_MAX_WORDS;
    if (rawUnsafe) {
      return false;
    }
  }
  // Must not equal full normalized long SEO title when still over limit
  const normalized = normalizeProductTitle(product.name);
  if (
    title.trim().toLowerCase() === normalized.trim().toLowerCase() &&
    normalized.length > MARKETING_TITLE_MAX_CHARS
  ) {
    return false;
  }
  return true;
}

function pickUsefulColor(pool: string[], colors: string[]): string | null {
  const fromColors = colors
    .map((c) => c.toLowerCase().replace(/[^a-z]/g, ""))
    .filter(Boolean);
  for (const c of fromColors) {
    if (pool.includes(c) && !TITLE_FILLER.has(c)) {
      return c;
    }
  }
  const known = [
    "pink",
    "blue",
    "black",
    "white",
    "red",
    "green",
    "beige",
    "brown",
    "purple",
    "yellow",
    "orange",
    "grey",
    "gray",
    "navy",
  ];
  return pickFirst(pool, known);
}

function detectSleeve(cleanName: string): string | null {
  if (/\blong\s+sleeve\b/i.test(cleanName)) {
    return "Long-Sleeve";
  }
  if (/\bshort\s+sleeve\b/i.test(cleanName)) {
    return "Short-Sleeve";
  }
  return null;
}

function categoryToNoun(category: string | null): string | null {
  if (!category) {
    return null;
  }
  const map: Record<string, string> = {
    dress: "Dress",
    dresses: "Dress",
    jean: "Jeans",
    jeans: "Jeans",
    jacket: "Jacket",
    coat: "Coat",
    bag: "Bag",
    bags: "Bag",
    shoe: "Shoes",
    shoes: "Shoes",
    crop: "Crop Top",
    top: "Top",
    tops: "Top",
    skirt: "Skirt",
    cardigan: "Cardigan",
    scarf: "Scarf",
    miniskirt: "Mini Skirt",
  };
  const key = category.toLowerCase().trim();
  return map[key] ?? titleCase(category);
}

function pickCategoryNounFromPool(pool: string[]): string | null {
  for (const noun of [
    "dress",
    "jeans",
    "jacket",
    "coat",
    "bag",
    "top",
    "skirt",
    "cardigan",
    "shoes",
  ]) {
    if (pool.includes(noun)) {
      return categoryToNoun(noun);
    }
  }
  return null;
}

function pickFirst(pool: string[], priorities: string[]): string | null {
  for (const p of priorities) {
    if (pool.includes(p)) {
      return p;
    }
  }
  return null;
}

function tokenize(text: string): string[] {
  return text
    .split(/\s+/)
    .map((t) => t.replace(/[^A-Za-z'-]/g, ""))
    .filter(Boolean);
}

function uniqueLower(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase().replace(/[^a-z']/g, "");
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(key);
  }
  return out;
}

function titleCase(value: string): string {
  return value
    .split(/(\s|-)/)
    .map((part) => {
      if (part === " " || part === "-") {
        return part;
      }
      if (!part) {
        return part;
      }
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join("");
}

function truncateWords(text: string, maxChars: number, maxWords: number): string {
  let words = text.split(/\s+/).filter(Boolean).slice(0, maxWords);
  let next = words.join(" ");
  while (next.length > maxChars && words.length > 1) {
    words = words.slice(0, -1);
    next = words.join(" ");
  }
  if (next.length > maxChars) {
    next = next.slice(0, maxChars).trim();
  }
  return next;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
