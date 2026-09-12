import { randomUUID } from "node:crypto";
import type { TikTokContentPlan } from "../tiktok/planTypes.js";
import type {
  TikTokContentPlanPatch,
  TikTokContentPlanRepository,
} from "./tiktokPlanTypes.js";

export class InMemoryTikTokContentPlanRepository
  implements TikTokContentPlanRepository
{
  private readonly byId = new Map<string, TikTokContentPlan>();

  async list(): Promise<TikTokContentPlan[]> {
    return [...this.byId.values()]
      .map(clone)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getById(id: string): Promise<TikTokContentPlan | null> {
    const found = this.byId.get(id);
    return found ? clone(found) : null;
  }

  async create(plan: TikTokContentPlan): Promise<TikTokContentPlan> {
    const id = plan.id || randomUUID();
    const now = new Date().toISOString();
    const next: TikTokContentPlan = {
      ...clone(plan),
      id,
      createdAt: plan.createdAt || now,
      updatedAt: now,
      archivedAt: plan.archivedAt ?? null,
    };
    this.byId.set(id, next);
    return clone(next);
  }

  async update(
    id: string,
    patch: TikTokContentPlanPatch,
  ): Promise<TikTokContentPlan> {
    const existing = this.byId.get(id);
    if (!existing) {
      throw new Error(`TikTok content plan "${id}" not found.`);
    }
    const next: TikTokContentPlan = {
      ...existing,
      ...patch,
      id,
      posts: patch.posts
        ? patch.posts.map((p) => ({ ...p, productIds: [...p.productIds] }))
        : existing.posts.map((p) => ({ ...p, productIds: [...p.productIds] })),
      selectedProductIds: patch.selectedProductIds
        ? [...patch.selectedProductIds]
        : [...existing.selectedProductIds],
      updatedAt: new Date().toISOString(),
    };
    this.byId.set(id, next);
    return clone(next);
  }

  async delete(id: string): Promise<void> {
    this.byId.delete(id);
  }

  clear(): void {
    this.byId.clear();
  }
}

function clone(plan: TikTokContentPlan): TikTokContentPlan {
  return {
    ...plan,
    selectedProductIds: [...plan.selectedProductIds],
    posts: plan.posts.map((p) => ({
      ...p,
      productIds: [...p.productIds],
    })),
  };
}
