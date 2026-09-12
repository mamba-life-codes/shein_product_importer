import {
  DEFAULT_CATEGORIES,
  slugifyCategoryId,
  type CategoryConfig,
} from "./defaults.js";

/**
 * In-memory category settings. Swap persistence later without changing callers.
 */
export class CategorySettingsService {
  private categories: CategoryConfig[];

  constructor(initial: CategoryConfig[] = DEFAULT_CATEGORIES) {
    this.categories = initial.map((c) => ({ ...c }));
  }

  getAll(): CategoryConfig[] {
    return this.categories.map((c) => ({ ...c }));
  }

  getEnabled(): CategoryConfig[] {
    return this.getAll().filter((c) => c.enabled);
  }

  getById(id: string): CategoryConfig | undefined {
    return this.categories.find((c) => c.id === id);
  }

  findByIdOrName(value: string): CategoryConfig | undefined {
    const trimmed = value.trim();
    return (
      this.categories.find((c) => c.id === trimmed) ??
      this.categories.find(
        (c) => c.name.toLowerCase() === trimmed.toLowerCase(),
      )
    );
  }

  replaceAll(categories: CategoryConfig[]): CategoryConfig[] {
    this.categories = categories.map((c) => ({ ...c }));
    return this.getAll();
  }

  add(input: {
    name: string;
    fee?: number;
    enabled?: boolean;
    id?: string;
  }): CategoryConfig {
    const name = input.name.trim();
    if (!name) {
      throw new Error("Category name is required.");
    }
    const id = (input.id?.trim() || slugifyCategoryId(name)).toLowerCase();
    if (!id) {
      throw new Error("Category id could not be derived from name.");
    }
    if (this.categories.some((c) => c.id === id)) {
      throw new Error(`Category id "${id}" already exists.`);
    }
    if (
      this.categories.some(
        (c) => c.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      throw new Error(`Category name "${name}" already exists.`);
    }
    const created: CategoryConfig = {
      id,
      name,
      enabled: input.enabled ?? true,
      fee: input.fee ?? 0,
    };
    this.categories.push(created);
    return { ...created };
  }

  update(
    id: string,
    patch: Partial<Pick<CategoryConfig, "name" | "fee" | "enabled">>,
  ): CategoryConfig {
    const index = this.categories.findIndex((c) => c.id === id);
    if (index < 0) {
      throw new Error(`Category "${id}" not found.`);
    }
    const current = this.categories[index];
    const next: CategoryConfig = {
      ...current,
      name:
        typeof patch.name === "string" && patch.name.trim()
          ? patch.name.trim()
          : current.name,
      fee:
        typeof patch.fee === "number" && Number.isFinite(patch.fee) && patch.fee >= 0
          ? patch.fee
          : current.fee,
      enabled:
        typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
    };
    if (
      this.categories.some(
        (c) =>
          c.id !== id &&
          c.name.toLowerCase() === next.name.toLowerCase(),
      )
    ) {
      throw new Error(`Category name "${next.name}" already exists.`);
    }
    this.categories[index] = next;
    return { ...next };
  }

  /**
   * Remove a category. Pass `assignedCategoryIds` of products currently using it.
   * Deletion is blocked when the category is still assigned.
   */
  remove(id: string, assignedCategoryIds: Iterable<string> = []): void {
    const index = this.categories.findIndex((c) => c.id === id);
    if (index < 0) {
      throw new Error(`Category "${id}" not found.`);
    }
    for (const assigned of assignedCategoryIds) {
      if (assigned === id) {
        throw new Error(
          `Cannot delete category "${id}" while it is assigned to products.`,
        );
      }
    }
    this.categories.splice(index, 1);
  }
}

let sharedCategorySettings: CategorySettingsService | null = null;

export function getCategorySettingsService(): CategorySettingsService {
  if (!sharedCategorySettings) {
    sharedCategorySettings = new CategorySettingsService();
  }
  return sharedCategorySettings;
}

/** Test helper — reset singleton. */
export function resetCategorySettingsService(
  initial?: CategoryConfig[],
): CategorySettingsService {
  sharedCategorySettings = new CategorySettingsService(initial);
  return sharedCategorySettings;
}
