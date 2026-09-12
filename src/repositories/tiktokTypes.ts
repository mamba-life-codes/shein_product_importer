import type {
  TikTokContent,
  TikTokContentStatus,
  TikTokCreativeConcept,
  TikTokProductRef,
  TikTokSlide,
  TikTokTone,
} from "../tiktok/types.js";
import type { TikTokFormatId } from "../tiktok/formats.js";
import type { TikTokBrandSettings } from "../tiktok/types.js";
import type { TikTokRecentConceptSummary } from "../tiktok/recentUsage.js";

export type TikTokContentPatch = Partial<{
  status: TikTokContentStatus;
  format: TikTokFormatId;
  productIds: string[];
  products: TikTokProductRef[];
  concept: TikTokCreativeConcept;
  hook: string;
  description: string;
  cta: string;
  slides: TikTokSlide[];
  tone: TikTokTone;
  exportedAt: string | null;
  postedAt: string | null;
  planId: string | null;
  planItemId: string | null;
}>;

export interface TikTokContentRepository {
  list(): Promise<TikTokContent[]>;
  getById(id: string): Promise<TikTokContent | null>;
  create(content: TikTokContent): Promise<TikTokContent>;
  update(id: string, patch: TikTokContentPatch): Promise<TikTokContent>;
  delete(id: string): Promise<void>;
  /** Recent format ids newest-first for AI variety. */
  listRecentFormats(limit?: number): Promise<TikTokFormatId[]>;
  /** Recent hooks/concepts newest-first for AI variety. */
  listRecentConcepts(limit?: number): Promise<TikTokRecentConceptSummary[]>;
}

export interface TikTokBrandSettingsRepository {
  get(): Promise<TikTokBrandSettings>;
  save(settings: TikTokBrandSettings): Promise<TikTokBrandSettings>;
}
