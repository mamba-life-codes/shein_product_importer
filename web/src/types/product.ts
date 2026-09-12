import type { ApprovalStatus } from "./approval";

/** Stable category id (e.g. "dress") or legacy display name during transition. */
export type ProductCategory = string;

export type PipelineStatus = "idle" | "loading" | "success" | "failed";

export type SheinVariant = {
  sku: string | null;
  attributes: string[];
  originalPrice: number | null;
  salePrice: number | null;
  currency: string | null;
  stock: boolean | null;
};

export type SheinProduct = {
  id: string;
  sku: string | null;
  name: string;
  originalPrice: number | null;
  salePrice: number | null;
  currency: string | null;
  attributes: string[];
  primaryImage: string | null;
  images: string[];
  stock: boolean | null;
  /** @deprecated Prefer finalCategory */
  category: ProductCategory | null;
  aiCategory: ProductCategory | null;
  aiConfidence: number | null;
  aiReason: string | null;
  finalCategory: ProductCategory | null;
  landedCost: number | null;
  /** @deprecated Prefer landedCost */
  calculatedPrice: number | null;
  sellingPrice: number | null;
  source: "shein";
  variants: SheinVariant[];
  sizes: string[];
  colors: string[];
};

export type ExtractionResult = {
  source: "shein";
  sourceUrl: string;
  extractedAt: string;
  totalProducts: number;
  availableProducts: number;
  unavailableProducts: number;
  products: SheinProduct[];
};

export type ReviewProduct = SheinProduct & {
  approvalStatus: ApprovalStatus;
  /** Dashboard prep — mirrors approvalStatus in V0.6. */
  reviewStatus?: ApprovalStatus;
  published?: boolean;
  classificationStatus?: PipelineStatus;
  contentStatus?: PipelineStatus;
  classifying?: boolean;
  classifyError?: string | null;
  showCategoryOverride?: boolean;
  socialContent?: ContentGenerationResult | null;
  generatingContent?: boolean;
  contentError?: string | null;
  editingContent?: boolean;
  postingStatus?: PostingStatus;
  publishError?: string | null;
  telegramPost?: {
    status: "posted";
    messageId?: number;
  } | null;
  /** Instagram publish state — independent from Telegram. */
  instagramPublished?: boolean;
  instagramPostingStatus?: InstagramPostingStatus;
  instagramMediaId?: string | null;
  instagramPublishedAt?: string | null;
  instagramError?: string | null;
  instagramPublishError?: string | null;
};

export type PostingStatus =
  | "not_posted"
  | "posting"
  | "posted"
  | "failed";

export type InstagramPostingStatus =
  | "idle"
  | "posting"
  | "published"
  | "failed";

export type ClassificationResponse = {
  category: ProductCategory;
  confidence: number;
  reason: string;
};

export type ContentGenerationResult = {
  title: string;
  body: string;
  caption: string;
};

export type PricingSettings = {
  shipmentMultiplier: number;
};

export type SocialContentSettings = {
  telegramUsername: string;
  phone1: string;
  phone2: string;
  availableOnHandText: string;
  saleText: string;
  qualityText: string;
  closingText: string;
};

export type CategoryConfig = {
  id: string;
  name: string;
  enabled: boolean;
  fee: number;
};