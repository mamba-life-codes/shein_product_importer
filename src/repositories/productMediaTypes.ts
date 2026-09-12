import type {
  ProductMediaAsset,
  ProductMediaAssetPatch,
} from "../media/types.js";

export interface ProductMediaAssetRepository {
  listByProductId(productId: string): Promise<ProductMediaAsset[]>;
  listReadyByProductId(productId: string): Promise<ProductMediaAsset[]>;
  findByProductAndSourceUrl(
    productId: string,
    sourceUrl: string,
  ): Promise<ProductMediaAsset | null>;
  findReadyBySha256(sha256: string): Promise<ProductMediaAsset | null>;
  upsert(asset: ProductMediaAsset): Promise<ProductMediaAsset>;
  update(id: string, patch: ProductMediaAssetPatch): Promise<ProductMediaAsset>;
}
