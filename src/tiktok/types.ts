import type { TikTokFormatId } from "./formats.js";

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

export const TIKTOK_TONES: readonly TikTokTone[] = [
  "elegant",
  "casual",
  "trendy",
  "bold",
  "minimal",
] as const;

export const DEFAULT_TIKTOK_TONE: TikTokTone = "trendy";

export type TikTokSlide = {
  id: string;
  /** Public or app-served URL for the rendered slide image (set after render). */
  imageUrl: string | null;
  headline: string;
  subheadline: string;
  productId?: string | null;
  /** Role helps the renderer choose layout. */
  role: "hook" | "product" | "cta" | "grid";
  /** Optional label overlay (A/B, #1, etc.). */
  label?: string | null;
  /** Product image URL used on product slides (authentic SHEIN CDN URL). */
  productImageUrl?: string | null;
};

export type TikTokCreativeConcept = {
  format: TikTokFormatId;
  hook: string;
  description: string;
  cta: string;
  /** Optional AI-suggested per-product titles (input product order). */
  marketingTitles?: string[];
};

export type TikTokProductRef = {
  id: string;
  name: string;
  category: string | null;
  sizes: string[];
  colors: string[];
  primaryImage: string | null;
  images: string[];
};

export type TikTokContent = {
  id: string;
  status: TikTokContentStatus;
  format: TikTokFormatId;
  productIds: string[];
  /** Snapshot of products at generation time (for re-render without lookup). */
  products: TikTokProductRef[];
  concept: TikTokCreativeConcept;
  hook: string;
  description: string;
  cta: string;
  slides: TikTokSlide[];
  /** Creative tone used at generation time. */
  tone: TikTokTone;
  exportedAt: string | null;
  postedAt: string | null;
  /** Optional link back to a Content Planner plan. */
  planId?: string | null;
  planItemId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TikTokBrandSettings = {
  brandName: string;
  /** When false, brand mark / footer watermark is omitted from rendered slides. */
  watermarkEnabled: boolean;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
};

export const SLIDE_WIDTH = 1080;
export const SLIDE_HEIGHT = 1350;
