export type ProductMediaAssetStatus = "pending" | "ready" | "failed";

export type ProductMediaAsset = {
  id: string;
  productId: string;
  sourceUrl: string;
  storagePath: string | null;
  publicUrl: string | null;
  contentType: string | null;
  width: number | null;
  height: number | null;
  fileSize: number | null;
  sha256: string | null;
  position: number;
  status: ProductMediaAssetStatus;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProductMediaAssetPatch = Partial<{
  storagePath: string | null;
  publicUrl: string | null;
  contentType: string | null;
  width: number | null;
  height: number | null;
  fileSize: number | null;
  sha256: string | null;
  position: number;
  status: ProductMediaAssetStatus;
  error: string | null;
}>;
