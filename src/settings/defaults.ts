/**
 * Configurable product category for pricing + AI classification.
 * `id` is the stable key stored on products (aiCategory / finalCategory).
 */
export type CategoryConfig = {
  id: string;
  name: string;
  enabled: boolean;
  fee: number;
};

export type PricingSettings = {
  /** Multiplier applied to SHEIN sourcePrice before adding category fee. Default 130. */
  shipmentMultiplier: number;
};

/**
 * Social / Telegram branding settings (V0.10).
 * Contact + template lines are application-controlled — never invented by AI.
 */
export type SocialContentSettings = {
  telegramUsername: string;
  phone1: string;
  phone2: string;
  availableOnHandText: string;
  saleText: string;
  qualityText: string;
  closingText: string;
};

/**
 * Default categories for V0.6.
 * Preserved fees: Dress 900, Crop 700, Bag 700, Others 400.
 * New categories start at fee 0 (unconfigured) until set in Settings.
 * Legacy "Complete" (fee 1000) is not in the default list — add via Settings if needed.
 */
export const DEFAULT_CATEGORIES: CategoryConfig[] = [
  { id: "crop", name: "Crop", enabled: true, fee: 700 },
  { id: "jeans", name: "Jeans", enabled: true, fee: 0 },
  { id: "jacket", name: "Jacket", enabled: true, fee: 0 },
  { id: "dress", name: "Dress", enabled: true, fee: 900 },
  { id: "miniskirt", name: "Miniskirt", enabled: true, fee: 0 },
  { id: "shoe", name: "Shoe", enabled: true, fee: 0 },
  { id: "bag", name: "Bag", enabled: true, fee: 700 },
  { id: "scarf", name: "Scarf", enabled: true, fee: 0 },
  { id: "coat", name: "Coat", enabled: true, fee: 0 },
  { id: "cardigan", name: "Cardigan", enabled: true, fee: 0 },
  { id: "others", name: "Others", enabled: true, fee: 400 },
];

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  shipmentMultiplier: 130,
};

export const DEFAULT_SOCIAL_CONTENT_SETTINGS: SocialContentSettings = {
  telegramUsername: "@jeremyorder",
  phone1: "0912106382",
  phone2: "14188966",
  availableOnHandText: "👉 Available on hand",
  saleText: "🏷 ON SALE 🔥",
  qualityText: "✨ Premium Quality",
  closingText: "✨ Unleash your inner sparkle ✨",
};

/** Display names for the default set (compat / docs). */
export const PRODUCT_CATEGORIES = DEFAULT_CATEGORIES.map((c) => c.name);

/** @deprecated Prefer CategoryConfig.id — kept as display-name union for older call sites. */
export type ProductCategory = string;

export function slugifyCategoryId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
