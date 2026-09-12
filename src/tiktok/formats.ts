/**
 * Central TikTok content format configuration (V0.12).
 * Do not hard-code these values inside React components.
 */

export type TikTokFormatId =
  | "this_or_that"
  | "pick_your_favorite"
  | "top_3"
  | "would_you_wear_it"
  | "color_battle"
  | "new_arrivals"
  | "single_product_showcase"
  | "style_combo";

export type TikTokFormatConfig = {
  id: TikTokFormatId;
  displayName: string;
  description: string;
  minProducts: number;
  maxProducts: number;
};

export const TIKTOK_FORMATS: Record<TikTokFormatId, TikTokFormatConfig> = {
  this_or_that: {
    id: "this_or_that",
    displayName: "This or That",
    description: "Two products head-to-head — pick A or B.",
    minProducts: 2,
    maxProducts: 2,
  },
  pick_your_favorite: {
    id: "pick_your_favorite",
    displayName: "Pick Your Favorite",
    description: "Show 2–4 options and ask the audience to choose.",
    minProducts: 2,
    maxProducts: 4,
  },
  top_3: {
    id: "top_3",
    displayName: "Top 3",
    description: "Rank three standout pieces.",
    minProducts: 3,
    maxProducts: 3,
  },
  would_you_wear_it: {
    id: "would_you_wear_it",
    displayName: "Would You Wear It?",
    description: "Single product reaction prompt.",
    minProducts: 1,
    maxProducts: 1,
  },
  color_battle: {
    id: "color_battle",
    displayName: "Color Battle",
    description: "Compare colorways or color-forward pieces.",
    minProducts: 2,
    maxProducts: 4,
  },
  new_arrivals: {
    id: "new_arrivals",
    displayName: "New Arrivals",
    description: "Showcase a batch of fresh arrivals.",
    minProducts: 2,
    maxProducts: 8,
  },
  single_product_showcase: {
    id: "single_product_showcase",
    displayName: "Single Product Showcase",
    description: "Hero spotlight for one product.",
    minProducts: 1,
    maxProducts: 1,
  },
  style_combo: {
    id: "style_combo",
    displayName: "Style Combo",
    description: "Outfit / complementary pieces together.",
    minProducts: 2,
    maxProducts: 4,
  },
};

export const TIKTOK_FORMAT_LIST: TikTokFormatConfig[] = Object.values(
  TIKTOK_FORMATS,
);

export const TIKTOK_FORMAT_IDS = TIKTOK_FORMAT_LIST.map((f) => f.id);

export function getTikTokFormat(id: string): TikTokFormatConfig | null {
  if (id in TIKTOK_FORMATS) {
    return TIKTOK_FORMATS[id as TikTokFormatId];
  }
  return null;
}

export function formatsCompatibleWithCount(
  productCount: number,
): TikTokFormatConfig[] {
  return TIKTOK_FORMAT_LIST.filter(
    (f) => productCount >= f.minProducts && productCount <= f.maxProducts,
  );
}

/**
 * Prefer keeping the AI/user format when valid; otherwise pick a compatible
 * format for the product count (used by Content Planner auto-repair).
 */
export function coerceFormatForProductCount(
  preferred: TikTokFormatId,
  productCount: number,
): TikTokFormatId {
  const preferredConfig = TIKTOK_FORMATS[preferred];
  if (
    preferredConfig &&
    productCount >= preferredConfig.minProducts &&
    productCount <= preferredConfig.maxProducts
  ) {
    return preferred;
  }

  const compatible = formatsCompatibleWithCount(productCount);
  if (compatible.length === 0) {
    throw new Error(
      `No TikTok format supports ${productCount} product(s).`,
    );
  }

  const preferredByCount: Record<number, TikTokFormatId[]> = {
    1: ["would_you_wear_it", "single_product_showcase"],
    2: [
      "this_or_that",
      "pick_your_favorite",
      "color_battle",
      "style_combo",
      "new_arrivals",
    ],
    3: [
      "top_3",
      "pick_your_favorite",
      "color_battle",
      "style_combo",
      "new_arrivals",
    ],
  };

  const ranked = preferredByCount[productCount] ?? [];
  for (const id of ranked) {
    if (compatible.some((f) => f.id === id)) {
      return id;
    }
  }
  return compatible[0]!.id;
}

export function assertProductCountForFormat(
  formatId: TikTokFormatId,
  productCount: number,
): void {
  const format = TIKTOK_FORMATS[formatId];
  if (
    productCount < format.minProducts ||
    productCount > format.maxProducts
  ) {
    throw new Error(
      `${format.displayName} requires ${format.minProducts}–${format.maxProducts} product(s); got ${productCount}.`,
    );
  }
}
