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
  format: string;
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
