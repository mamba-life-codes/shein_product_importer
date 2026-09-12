import { randomUUID } from "node:crypto";
import type { TikTokFormatId } from "../tiktok/formats.js";
import { DEFAULT_TIKTOK_TONE, type TikTokContent } from "../tiktok/types.js";
import {
  summarizeRecentConcepts,
  type TikTokRecentConceptSummary,
} from "../tiktok/recentUsage.js";
import type {
  TikTokContentPatch,
  TikTokContentRepository,
} from "./tiktokTypes.js";

export class InMemoryTikTokContentRepository
  implements TikTokContentRepository
{
  private readonly byId = new Map<string, TikTokContent>();

  async list(): Promise<TikTokContent[]> {
    return [...this.byId.values()]
      .map(clone)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getById(id: string): Promise<TikTokContent | null> {
    const found = this.byId.get(id);
    return found ? clone(found) : null;
  }

  async create(content: TikTokContent): Promise<TikTokContent> {
    const id = content.id || randomUUID();
    const now = new Date().toISOString();
    const next: TikTokContent = {
      ...clone(content),
      id,
      tone: content.tone ?? DEFAULT_TIKTOK_TONE,
      exportedAt: content.exportedAt ?? null,
      postedAt: content.postedAt ?? null,
      createdAt: content.createdAt || now,
      updatedAt: now,
    };
    this.byId.set(id, next);
    return clone(next);
  }

  async update(id: string, patch: TikTokContentPatch): Promise<TikTokContent> {
    const existing = this.byId.get(id);
    if (!existing) {
      throw new Error(`TikTok content "${id}" not found.`);
    }
    const next: TikTokContent = {
      ...existing,
      ...patch,
      id,
      slides: patch.slides
        ? patch.slides.map((s) => ({ ...s }))
        : existing.slides,
      products: patch.products
        ? patch.products.map((p) => ({
            ...p,
            sizes: [...p.sizes],
            colors: [...p.colors],
            images: [...p.images],
          }))
        : existing.products,
      concept: patch.concept ? { ...patch.concept } : existing.concept,
      exportedAt:
        patch.exportedAt !== undefined ? patch.exportedAt : existing.exportedAt,
      postedAt:
        patch.postedAt !== undefined ? patch.postedAt : existing.postedAt,
      planId: patch.planId !== undefined ? patch.planId : existing.planId,
      planItemId:
        patch.planItemId !== undefined ? patch.planItemId : existing.planItemId,
      tone: patch.tone ?? existing.tone,
      updatedAt: new Date().toISOString(),
    };
    this.byId.set(id, next);
    return clone(next);
  }

  async delete(id: string): Promise<void> {
    this.byId.delete(id);
  }

  async listRecentFormats(limit = 8): Promise<TikTokFormatId[]> {
    const items = await this.list();
    return items
      .filter((c) => c.status !== "archived")
      .slice(0, limit)
      .map((c) => c.format);
  }

  async listRecentConcepts(limit = 8): Promise<TikTokRecentConceptSummary[]> {
    return summarizeRecentConcepts(await this.list(), limit);
  }

  clear(): void {
    this.byId.clear();
  }
}

function clone(content: TikTokContent): TikTokContent {
  return {
    ...content,
    tone: content.tone ?? DEFAULT_TIKTOK_TONE,
    exportedAt: content.exportedAt ?? null,
    postedAt: content.postedAt ?? null,
    planId: content.planId ?? null,
    planItemId: content.planItemId ?? null,
    productIds: [...content.productIds],
    products: content.products.map((p) => ({
      ...p,
      sizes: [...p.sizes],
      colors: [...p.colors],
      images: [...p.images],
    })),
    concept: { ...content.concept },
    slides: content.slides.map((s) => ({ ...s })),
  };
}
