import type { TikTokFormatId } from "./formats.js";

export type TikTokPlanStatus = "draft" | "generating" | "ready" | "archived";

export type TikTokPlanItemStatus =
  | "planned"
  | "waiting"
  | "generating"
  | "complete"
  | "failed";

export type TikTokPlanItem = {
  id: string;
  label: string;
  format: TikTokFormatId;
  productIds: string[];
  hook: string;
  reason: string;
  preferredDay?: string | null;
  status: TikTokPlanItemStatus;
  generatedContentId?: string | null;
  error?: string | null;
};

export type TikTokContentPlan = {
  id: string;
  status: TikTokPlanStatus;
  requestedPostCount: number;
  selectedProductIds: string[];
  posts: TikTokPlanItem[];
  aiProvider: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
};

export const PLAN_MIN_PRODUCTS = 2;
export const PLAN_MAX_PRODUCTS = 20;
export const PLAN_MIN_POSTS = 3;
export const PLAN_MAX_POSTS = 5;
export const PLAN_DEFAULT_POSTS = 3;
export const PLAN_BATCH_CONCURRENCY = 2;
