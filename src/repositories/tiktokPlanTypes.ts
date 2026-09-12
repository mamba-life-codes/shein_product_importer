import type {
  TikTokContentPlan,
  TikTokPlanItem,
  TikTokPlanStatus,
} from "../tiktok/planTypes.js";

export type TikTokContentPlanPatch = Partial<{
  status: TikTokPlanStatus;
  requestedPostCount: number;
  selectedProductIds: string[];
  posts: TikTokPlanItem[];
  aiProvider: string;
  archivedAt: string | null;
}>;

export interface TikTokContentPlanRepository {
  list(): Promise<TikTokContentPlan[]>;
  getById(id: string): Promise<TikTokContentPlan | null>;
  create(plan: TikTokContentPlan): Promise<TikTokContentPlan>;
  update(id: string, patch: TikTokContentPlanPatch): Promise<TikTokContentPlan>;
  delete(id: string): Promise<void>;
}
