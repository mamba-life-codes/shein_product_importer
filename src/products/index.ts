export {
  normalizeProductTitle,
  buildCleanProductForAi,
  isLikelyRetailerToken,
  FASHION_DESCRIPTOR_WORDS,
  type CleanProductForAi,
} from "./ProductTitleNormalizer.js";
export {
  resolveMarketingTitle,
  buildFallbackMarketingTitle,
  sanitizeMarketingTitle,
  isAcceptableMarketingTitle,
  MARKETING_TITLE_MAX_CHARS,
  MARKETING_TITLE_MAX_WORDS,
  type MarketingTitleProductContext,
} from "./MarketingTitle.js";
