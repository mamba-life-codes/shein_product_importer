import {
  applyProductPatch,
  cloneProduct,
  mergeImportOntoExisting,
  sheinToPersisted,
} from "./productMerge.js";
import type {
  PersistedProduct,
  ProductPatch,
  ProductRepository,
  ProductUpsertInput,
} from "./types.js";

export class InMemoryProductRepository implements ProductRepository {
  private readonly byId = new Map<string, PersistedProduct>();

  async list(): Promise<PersistedProduct[]> {
    return [...this.byId.values()]
      .map(cloneProduct)
      .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  }

  async getById(id: string): Promise<PersistedProduct | null> {
    const found = this.byId.get(id);
    return found ? cloneProduct(found) : null;
  }

  async upsertFromImport(
    inputs: ProductUpsertInput[],
  ): Promise<PersistedProduct[]> {
    const now = new Date().toISOString();
    const results: PersistedProduct[] = [];

    for (const input of inputs) {
      const id = input.product.id;
      const existing = this.byId.get(id);
      let next: PersistedProduct;
      if (existing) {
        next = mergeImportOntoExisting(existing, input.product);
        if (input.sourceUrl !== undefined) {
          next.sourceUrl = input.sourceUrl;
        }
        if (input.extractedAt !== undefined) {
          next.extractedAt = input.extractedAt;
        }
      } else {
        next = sheinToPersisted(input.product, {
          sourceUrl: input.sourceUrl ?? null,
          extractedAt: input.extractedAt ?? null,
          createdAt: now,
          updatedAt: now,
        });
      }
      this.byId.set(id, next);
      results.push(cloneProduct(next));
    }

    return results;
  }

  async update(id: string, patch: ProductPatch): Promise<PersistedProduct> {
    const existing = this.byId.get(id);
    if (!existing) {
      throw new Error(`Product "${id}" not found.`);
    }
    const next = applyProductPatch(existing, patch);
    this.byId.set(id, next);
    return cloneProduct(next);
  }

  async delete(id: string): Promise<void> {
    this.byId.delete(id);
  }

  /** Test helper */
  clear(): void {
    this.byId.clear();
  }
}
