import type {
  CategoryConfig,
  PricingSettings,
  SocialContentSettings,
} from "../settings/defaults.js";
import type {
  SheinProduct,
  SheinVariant,
} from "../types/Product.js";

export type PersistedApprovalStatus = "pending" | "approved" | "rejected";
export type PersistedPostingStatus =
  | "not_posted"
  | "posting"
  | "posted"
  | "failed";

/** Instagram-only posting lifecycle — independent from Telegram. */
export type PersistedInstagramPostingStatus =
  | "idle"
  | "posting"
  | "published"
  | "failed";

export type SocialContentFields = {
  title: string;
  body: string;
  caption: string;
};

/**
 * Full product record used by API + repositories.
 * `id` is the SHEIN goods_id (source_product_id) for stable frontend keys.
 */
export type PersistedProduct = SheinProduct & {
  approvalStatus: PersistedApprovalStatus;
  reviewStatus?: PersistedApprovalStatus;
  published: boolean;
  postingStatus: PersistedPostingStatus;
  socialContent: SocialContentFields | null;
  /** Last AI-generated content (before user edits). */
  generatedContent: SocialContentFields | null;
  telegramPost: {
    status: "posted";
    messageId?: number;
    messageIds?: number[];
    mediaGroupId?: string | null;
    chatId?: string | number;
  } | null;
  /** Instagram publish state — never shared with Telegram fields. */
  instagramPublished: boolean;
  instagramPostingStatus: PersistedInstagramPostingStatus;
  instagramMediaId: string | null;
  instagramPublishedAt: string | null;
  instagramError: string | null;
  sourceUrl?: string | null;
  extractedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type ProductUpsertInput = {
  product: SheinProduct;
  sourceUrl?: string | null;
  extractedAt?: string | null;
};

export type ProductPatch = Partial<{
  approvalStatus: PersistedApprovalStatus;
  finalCategory: string | null;
  category: string | null;
  aiCategory: string | null;
  aiConfidence: number | null;
  aiReason: string | null;
  landedCost: number | null;
  calculatedPrice: number | null;
  sellingPrice: number | null;
  published: boolean;
  postingStatus: PersistedPostingStatus;
  socialContent: SocialContentFields | null;
  generatedContent: SocialContentFields | null;
  telegramPost: PersistedProduct["telegramPost"];
  instagramPublished: boolean;
  instagramPostingStatus: PersistedInstagramPostingStatus;
  instagramMediaId: string | null;
  instagramPublishedAt: string | null;
  instagramError: string | null;
}>;

export type ProductEventType =
  | "imported"
  | "classified"
  | "content_generated"
  | "approved"
  | "rejected"
  | "published"
  | "publish_failed"
  | "instagram_published"
  | "instagram_publish_failed"
  | "category_changed"
  | "content_edited";

export interface ProductRepository {
  list(): Promise<PersistedProduct[]>;
  getById(id: string): Promise<PersistedProduct | null>;
  /**
   * Upsert SHEIN products. Protects user approval/content/publish fields
   * when the same source product already exists.
   */
  upsertFromImport(inputs: ProductUpsertInput[]): Promise<PersistedProduct[]>;
  update(id: string, patch: ProductPatch): Promise<PersistedProduct>;
  delete(id: string): Promise<void>;
}

export interface CategoryRepository {
  list(): Promise<CategoryConfig[]>;
  replaceAll(categories: CategoryConfig[]): Promise<CategoryConfig[]>;
  upsert(category: CategoryConfig): Promise<CategoryConfig>;
  remove(id: string): Promise<void>;
}

export interface PricingSettingsRepository {
  get(): Promise<PricingSettings>;
  save(settings: PricingSettings): Promise<PricingSettings>;
}

export interface SocialContentSettingsRepository {
  get(): Promise<SocialContentSettings>;
  save(settings: SocialContentSettings): Promise<SocialContentSettings>;
}

export interface ProductEventRepository {
  record(
    productId: string,
    eventType: ProductEventType,
    metadata?: Record<string, unknown>,
  ): Promise<void>;
}

export type {
  SheinVariant,
  CategoryConfig,
  PricingSettings,
  SocialContentSettings,
};
