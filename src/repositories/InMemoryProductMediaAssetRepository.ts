import { randomUUID } from "node:crypto";
import type {
  ProductMediaAsset,
  ProductMediaAssetPatch,
} from "../media/types.js";
import type { ProductMediaAssetRepository } from "./productMediaTypes.js";

export class InMemoryProductMediaAssetRepository
  implements ProductMediaAssetRepository
{
  private readonly byId = new Map<string, ProductMediaAsset>();

  async listByProductId(productId: string): Promise<ProductMediaAsset[]> {
    return [...this.byId.values()]
      .filter((a) => a.productId === productId)
      .map(clone)
      .sort((a, b) => a.position - b.position);
  }

  async listReadyByProductId(productId: string): Promise<ProductMediaAsset[]> {
    return (await this.listByProductId(productId)).filter(
      (a) => a.status === "ready" && Boolean(a.publicUrl),
    );
  }

  async findByProductAndSourceUrl(
    productId: string,
    sourceUrl: string,
  ): Promise<ProductMediaAsset | null> {
    const found = [...this.byId.values()].find(
      (a) => a.productId === productId && a.sourceUrl === sourceUrl,
    );
    return found ? clone(found) : null;
  }

  async findReadyBySha256(sha256: string): Promise<ProductMediaAsset | null> {
    const found = [...this.byId.values()].find(
      (a) => a.sha256 === sha256 && a.status === "ready" && a.publicUrl,
    );
    return found ? clone(found) : null;
  }

  async upsert(asset: ProductMediaAsset): Promise<ProductMediaAsset> {
    const existing = await this.findByProductAndSourceUrl(
      asset.productId,
      asset.sourceUrl,
    );
    const now = new Date().toISOString();
    const next: ProductMediaAsset = {
      ...asset,
      id: existing?.id ?? asset.id ?? randomUUID(),
      createdAt: existing?.createdAt ?? asset.createdAt ?? now,
      updatedAt: now,
    };
    this.byId.set(next.id, next);
    return clone(next);
  }

  async update(
    id: string,
    patch: ProductMediaAssetPatch,
  ): Promise<ProductMediaAsset> {
    const existing = this.byId.get(id);
    if (!existing) {
      throw new Error(`Product media asset "${id}" not found.`);
    }
    const next: ProductMediaAsset = {
      ...existing,
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.byId.set(id, next);
    return clone(next);
  }

  clear(): void {
    this.byId.clear();
  }
}

function clone(asset: ProductMediaAsset): ProductMediaAsset {
  return { ...asset };
}
