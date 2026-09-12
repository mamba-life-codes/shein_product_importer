import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import type {
  TikTokContentPlan,
  TikTokPlanItem,
  TikTokPlanStatus,
} from "../tiktok/planTypes.js";
import type {
  TikTokContentPlanPatch,
  TikTokContentPlanRepository,
} from "./tiktokPlanTypes.js";

type PlanRow = {
  id: string;
  status: TikTokPlanStatus;
  requested_post_count: number;
  selected_product_ids: string[];
  posts: TikTokPlanItem[];
  ai_provider: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

function normalizePlanPosts(raw: unknown): TikTokPlanItem[] {
  let value: unknown = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const productIds = Array.isArray(item.productIds)
      ? item.productIds.filter((id): id is string => typeof id === "string")
      : Array.isArray(item.product_ids)
        ? item.product_ids.filter((id): id is string => typeof id === "string")
        : [];
    return {
      id: typeof item.id === "string" ? item.id : `item-${index + 1}`,
      label:
        typeof item.label === "string" ? item.label : `Post ${index + 1}`,
      format: typeof item.format === "string" ? (item.format as TikTokPlanItem["format"]) : "this_or_that",
      productIds,
      hook: typeof item.hook === "string" ? item.hook : "",
      reason: typeof item.reason === "string" ? item.reason : "",
      preferredDay:
        typeof item.preferredDay === "string"
          ? item.preferredDay
          : typeof item.preferred_day === "string"
            ? item.preferred_day
            : null,
      status:
        typeof item.status === "string"
          ? (item.status as TikTokPlanItem["status"])
          : "planned",
      generatedContentId:
        typeof item.generatedContentId === "string"
          ? item.generatedContentId
          : typeof item.generated_content_id === "string"
            ? item.generated_content_id
            : null,
      error: typeof item.error === "string" ? item.error : null,
    };
  });
}

function rowToPlan(row: PlanRow): TikTokContentPlan {
  return {
    id: row.id,
    status: row.status,
    requestedPostCount: row.requested_post_count,
    selectedProductIds: row.selected_product_ids ?? [],
    posts: normalizePlanPosts(row.posts),
    aiProvider: row.ai_provider,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at ?? null,
  };
}

function planToRow(plan: TikTokContentPlan): Record<string, unknown> {
  return {
    id: plan.id,
    status: plan.status,
    requested_post_count: plan.requestedPostCount,
    selected_product_ids: plan.selectedProductIds,
    posts: plan.posts,
    ai_provider: plan.aiProvider,
    archived_at: plan.archivedAt,
    updated_at: new Date().toISOString(),
  };
}

export class SupabaseTikTokContentPlanRepository
  implements TikTokContentPlanRepository
{
  constructor(private readonly client: SupabaseAdminClient) {}

  async list(): Promise<TikTokContentPlan[]> {
    const { data, error } = await this.client
      .from("tiktok_content_plans")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return ((data ?? []) as PlanRow[]).map(rowToPlan);
  }

  async getById(id: string): Promise<TikTokContentPlan | null> {
    const { data, error } = await this.client
      .from("tiktok_content_plans")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return data ? rowToPlan(data as PlanRow) : null;
  }

  async create(plan: TikTokContentPlan): Promise<TikTokContentPlan> {
    const row = {
      ...planToRow(plan),
      created_at: plan.createdAt || new Date().toISOString(),
    };
    const { data, error } = await this.client
      .from("tiktok_content_plans")
      .insert(row)
      .select("*")
      .single();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return rowToPlan(data as PlanRow);
  }

  async update(
    id: string,
    patch: TikTokContentPlanPatch,
  ): Promise<TikTokContentPlan> {
    const current = await this.getById(id);
    if (!current) {
      throw new Error(`TikTok content plan "${id}" not found.`);
    }
    const next: TikTokContentPlan = {
      ...current,
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    const { data, error } = await this.client
      .from("tiktok_content_plans")
      .update(planToRow(next))
      .eq("id", id)
      .select("*")
      .single();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return rowToPlan(data as PlanRow);
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.client
      .from("tiktok_content_plans")
      .delete()
      .eq("id", id);
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
  }
}
