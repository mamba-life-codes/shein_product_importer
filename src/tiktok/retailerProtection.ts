/**
 * Lightweight SHEIN retailer / storefront name protection for TikTok AI copy.
 * Final safety net after ProductTitleNormalizer + AI generation.
 */

import {
  FASHION_DESCRIPTOR_WORDS,
  isLikelyRetailerToken,
  normalizeProductTitle,
} from "../products/ProductTitleNormalizer.js";

/** @deprecated Prefer FASHION_DESCRIPTOR_WORDS — kept for existing imports/tests. */
export const SAFE_FASHION_WORDS = FASHION_DESCRIPTOR_WORDS;

/**
 * Guess retailer/storefront tokens from a product title for output scrubbing.
 */
export function extractLeadingRetailerTokens(productName: string): string[] {
  const found: string[] = [];
  const brandMatch = productName.match(
    /^(?:brand|by)\s*:?\s*([A-Za-z][A-Za-z0-9']{3,})/i,
  );
  if (brandMatch && isLikelyRetailerToken(brandMatch[1])) {
    found.push(brandMatch[1]);
  }

  const dashMatch = productName.match(
    /^([A-Za-z][A-Za-z0-9']{3,})\s*[-–—:|]\s+/,
  );
  if (dashMatch && isLikelyRetailerToken(dashMatch[1])) {
    found.push(dashMatch[1]);
  }

  const tokens = productName.trim().split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    const first = tokens[0].replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, "");
    if (first && isLikelyRetailerToken(first)) {
      found.push(first);
    }
  }

  // Dedupe case-insensitively
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const token of found) {
    const key = token.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(token);
  }
  return unique;
}

export function collectRetailerTokensFromProducts(
  products: { name: string; attributes?: string[] }[],
): string[] {
  const set = new Set<string>();
  for (const product of products) {
    for (const token of extractLeadingRetailerTokens(product.name)) {
      set.add(token);
    }
  }
  return [...set];
}

/** Strip leading retailer tokens — delegates to shared title normalizer. */
export function sanitizeProductNameForAi(productName: string): string {
  return normalizeProductTitle(productName);
}

export function textContainsRetailerName(
  text: string,
  retailers: string[],
): boolean {
  if (!text || retailers.length === 0) {
    return false;
  }
  for (const token of retailers) {
    const re = new RegExp(`\\b${escapeRegExp(token)}\\b`, "i");
    if (re.test(text)) {
      return true;
    }
  }
  return false;
}

/**
 * Remove obvious retailer/store tokens from marketing text.
 * Preserves surrounding wording; collapses extra spaces.
 */
export function scrubRetailerNamesFromText(
  text: string,
  retailers: string[],
): string {
  let next = text;
  for (const token of retailers) {
    const re = new RegExp(`\\b${escapeRegExp(token)}\\b`, "gi");
    next = next.replace(re, "");
  }
  return next.replace(/\s{2,}/g, " ").replace(/\s+([,.!?])/g, "$1").trim();
}

export function scrubConceptRetailerNames<
  T extends { hook: string; description: string; cta: string },
>(concept: T, retailers: string[]): T {
  if (retailers.length === 0) {
    return concept;
  }
  return {
    ...concept,
    hook: scrubRetailerNamesFromText(concept.hook, retailers),
    description: scrubRetailerNamesFromText(concept.description, retailers),
    cta: scrubRetailerNamesFromText(concept.cta, retailers),
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
