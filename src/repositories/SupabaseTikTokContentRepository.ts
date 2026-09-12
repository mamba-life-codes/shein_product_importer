import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import type { TikTokFormatId } from "../tiktok/formats.js";
import {
  DEFAULT_TIKTOK_TONE,
  type TikTokContent,
  type TikTokCreativeConcept,
  type TikTokProductRef,
  type TikTokSlide,
  type TikTokTone,
} from "../tiktok/types.js";
import {
  summarizeRecentConcepts,
  type TikTokRecentConceptSummary,
} from "../tiktok/recentUsage.js";
import type {
  TikTokContentPatch,
  TikTokContentRepository,
} from "./tiktokTypes.js";

type ContentRow = {
  id: string;
  status: TikTokContent["status"];
  format: TikTokFormatId;
  product_ids: string[];
  products_snapshot: TikTokProductRef[];
  concept: TikTokCreativeConcept;
  hook: string;
  description: string;
  cta: string;
  slides: TikTokSlide[];
  tone?: TikTokTone | null;
  exported_at?: string | null;
  posted_at?: string | null;
  plan_id?: string | null;
  plan_item_id?: string | null;
  created_at: string;
  updated_at: string;
};

function rowToContent(row: ContentRow): TikTokContent {
  return {
    id: row.id,
    status: row.status,
    format: row.format,
    productIds: row.product_ids ?? [],
    products: row.products_snapshot ?? [],
    concept: row.concept,
    hook: row.hook,
    description: row.description,
    cta: row.cta,
    slides: row.slides ?? [],
    tone: row.tone ?? DEFAULT_TIKTOK_TONE,
    exportedAt: row.exported_at ?? null,
    postedAt: row.posted_at ?? null,
    planId: row.plan_id ?? null,
    planItemId: row.plan_item_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function contentToRow(content: TikTokContent): Record<string, unknown> {
  return {
    id: content.id,
    status: content.status,
    format: content.format,
    product_ids: content.productIds,
    products_snapshot: content.products,
    concept: content.concept,
    hook: content.hook,
    description: content.description,
    cta: content.cta,
    slides: content.slides,
    tone: content.tone ?? DEFAULT_TIKTOK_TONE,
    exported_at: content.exportedAt ?? null,
    posted_at: content.postedAt ?? null,
    plan_id: content.planId ?? null,
    plan_item_id: content.planItemId ?? null,
    updated_at: new Date().toISOString(),
  };
}

export class SupabaseTikTokContentRepository
  implements TikTokContentRepository
{
  constructor(private readonly client: SupabaseAdminClient) {}

  async list(): Promise<TikTokContent[]> {
    const { data, error } = await this.client
      .from("tiktok_contents")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return ((data ?? []) as ContentRow[]).map(rowToContent);
  }

  async getById(id: string): Promise<TikTokContent | null> {
    const { data, error } = await this.client
      .from("tiktok_contents")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return data ? rowToContent(data as ContentRow) : null;
  }

  async create(content: TikTokContent): Promise<TikTokContent> {
    const row = {
      ...contentToRow(content),
      created_at: content.createdAt || new Date().toISOString(),
    };
    const { data, error } = await this.client
      .from("tiktok_contents")
      .insert(row)
      .select("*")
      .single();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return rowToContent(data as ContentRow);
  }

  async update(id: string, patch: TikTokContentPatch): Promise<TikTokContent> {
    const current = await this.getById(id);
    if (!current) {
      throw new Error(`TikTok content "${id}" not found.`);
    }
    const next: TikTokContent = {
      ...current,
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    const { data, error } = await this.client
      .from("tiktok_contents")
      .update(contentToRow(next))
      .eq("id", id)
      .select("*")
      .single();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return rowToContent(data as ContentRow);
  }

  async delete(id: string): Promise<void> {
    const { error } = await this.client
      .from("tiktok_contents")
      .delete()
      .eq("id", id);
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
  }

  async listRecentFormats(limit = 8): Promise<TikTokFormatId[]> {
    const { data, error } = await this.client
      .from("tiktok_contents")
      .select("format, status")
      .order("created_at", { ascending: false })
      .limit(limit * 2);
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return ((data ?? []) as { format: TikTokFormatId; status: string }[])
      .filter((r) => r.status !== "archived")
      .slice(0, limit)
      .map((r) => r.format);
  }

  async listRecentConcepts(limit = 8): Promise<TikTokRecentConceptSummary[]> {
    return summarizeRecentConcepts(await this.list(), limit);
  }
}
