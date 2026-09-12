import {
  DEFAULT_CATEGORIES,
  type CategoryConfig,
} from "../settings/defaults.js";
import type { CategoryRepository } from "./types.js";

export class InMemoryCategoryRepository implements CategoryRepository {
  private categories: CategoryConfig[] = [];

  async list(): Promise<CategoryConfig[]> {
    return this.categories.map((c) => ({ ...c }));
  }

  async replaceAll(categories: CategoryConfig[]): Promise<CategoryConfig[]> {
    this.categories = categories.map((c) => ({ ...c }));
    return this.list();
  }

  async upsert(category: CategoryConfig): Promise<CategoryConfig> {
    const index = this.categories.findIndex((c) => c.id === category.id);
    if (index >= 0) {
      this.categories[index] = { ...category };
    } else {
      this.categories.push({ ...category });
    }
    return { ...category };
  }

  async remove(id: string): Promise<void> {
    this.categories = this.categories.filter((c) => c.id !== id);
  }

  /** Seed defaults when empty (idempotent). */
  async ensureDefaults(): Promise<CategoryConfig[]> {
    if (this.categories.length === 0) {
      this.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
    }
    return this.list();
  }

  clear(): void {
    this.categories = [];
  }
}
