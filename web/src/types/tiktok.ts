export type TikTokFormatId =
  | "this_or_that"
  | "pick_your_favorite"
  | "top_3"
  | "would_you_wear_it"
  | "color_battle"
  | "new_arrivals"
  | "single_product_showcase"
  | "style_combo";

export type TikTokContentStatus =
  | "draft"
  | "ready"
  | "exported"
  | "posted"
  | "archived";

export type TikTokTone =
  | "elegant"
  | "casual"
  | "trendy"
  | "bold"
  | "minimal";

export type TikTokFormatConfig = {
  id: TikTokFormatId;
  displayName: string;
  description: string;
  minProducts: number;
  maxProducts: number;
};

export type TikTokSlide = {
  id: string;
  imageUrl: string | null;
  headline: string;
  subheadline: string;
  productId?: string | null;
  role: "hook" | "product" | "cta" | "grid";
  label?: string | null;
  productImageUrl?: string | null;
};

export type TikTokContent = {
  id: string;
  status: TikTokContentStatus;
  format: TikTokFormatId;
  productIds: string[];
  products: {
    id: string;
    name: string;
    category: string | null;
    sizes: string[];
    colors: string[];
    primaryImage: string | null;
    images: string[];
  }[];
  concept: {
    format: TikTokFormatId;
    hook: string;
    description: string;
    cta: string;
    marketingTitles?: string[];
  };
  hook: string;
  description: string;
  cta: string;
  slides: TikTokSlide[];
  tone?: TikTokTone;
  exportedAt?: string | null;
  postedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TikTokBrandSettings = {
  brandName: string;
  watermarkEnabled: boolean;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
};

export type TikTokProductUsageWarning = {
  productId: string;
  productName: string;
  previousContentId: string;
  previousFormat: TikTokFormatId;
  previousCreatedAt: string;
  previousHook: string;
};
