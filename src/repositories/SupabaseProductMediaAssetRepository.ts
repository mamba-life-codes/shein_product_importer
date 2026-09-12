import { randomUUID } from "node:crypto";
import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import type {
  ProductMediaAsset,
  ProductMediaAssetPatch,
  ProductMediaAssetStatus,
} from "../media/types.js";
import type { ProductMediaAssetRepository } from "./productMediaTypes.js";

type Row = {
  id: string;
  product_id: string;
  source_url: string;
  storage_path: string | null;
  public_url: string | null;
  content_type: string | null;
  width: number | null;
  height: number | null;
  file_size: number | null;
  sha256: string | null;
  position: number;
  status: ProductMediaAssetStatus;
  error: string | null;
  created_at: string;
  updated_at: string;
};

function rowToAsset(row: Row): ProductMediaAsset {
  return {
    id: row.id,
    productId: row.product_id,
    sourceUrl: row.source_url,
    storagePath: row.storage_path,
    publicUrl: row.public_url,
    contentType: row.content_type,
    width: row.width,
    height: row.height,
    fileSize: row.file_size,
    sha256: row.sha256,
    position: row.position,
    status: row.status,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function assetToRow(asset: ProductMediaAsset): Record<string, unknown> {
  return {
    id: asset.id,
    product_id: asset.productId,
    source_url: asset.sourceUrl,
    storage_path: asset.storagePath,
    public_url: asset.publicUrl,
    content_type: asset.contentType,
    width: asset.width,
    height: asset.height,
    file_size: asset.fileSize,
    sha256: asset.sha256,
    position: asset.position,
    status: asset.status,
    error: asset.error,
    updated_at: new Date().toISOString(),
  };
}

export class SupabaseProductMediaAssetRepository
  implements ProductMediaAssetRepository
{
  constructor(private readonly client: SupabaseAdminClient) {}

  async listByProductId(productId: string): Promise<ProductMediaAsset[]> {
    const { data, error } = await this.client
      .from("product_media_assets")
      .select("*")
      .eq("product_id", productId)
      .order("position", { ascending: true });
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return ((data ?? []) as Row[]).map(rowToAsset);
  }

  async listReadyByProductId(productId: string): Promise<ProductMediaAsset[]> {
    const { data, error } = await this.client
      .from("product_media_assets")
      .select("*")
      .eq("product_id", productId)
      .eq("status", "ready")
      .order("position", { ascending: true });
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return ((data ?? []) as Row[])
      .map(rowToAsset)
      .filter((a) => Boolean(a.publicUrl));
  }

  async findByProductAndSourceUrl(
    productId: string,
    sourceUrl: string,
  ): Promise<ProductMediaAsset | null> {
    const { data, error } = await this.client
      .from("product_media_assets")
      .select("*")
      .eq("product_id", productId)
      .eq("source_url", sourceUrl)
      .maybeSingle();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return data ? rowToAsset(data as Row) : null;
  }

  async findReadyBySha256(sha256: string): Promise<ProductMediaAsset | null> {
    const { data, error } = await this.client
      .from("product_media_assets")
      .select("*")
      .eq("sha256", sha256)
      .eq("status", "ready")
      .not("public_url", "is", null)
      .limit(1)
      .maybeSingle();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return data ? rowToAsset(data as Row) : null;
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
    const { data, error } = await this.client
      .from("product_media_assets")
      .upsert(
        {
          ...assetToRow(next),
          created_at: next.createdAt,
        },
        { onConflict: "product_id,source_url" },
      )
      .select("*")
      .single();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return rowToAsset(data as Row);
  }

  async update(
    id: string,
    patch: ProductMediaAssetPatch,
  ): Promise<ProductMediaAsset> {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.storagePath !== undefined) payload.storage_path = patch.storagePath;
    if (patch.publicUrl !== undefined) payload.public_url = patch.publicUrl;
    if (patch.contentType !== undefined) payload.content_type = patch.contentType;
    if (patch.width !== undefined) payload.width = patch.width;
    if (patch.height !== undefined) payload.height = patch.height;
    if (patch.fileSize !== undefined) payload.file_size = patch.fileSize;
    if (patch.sha256 !== undefined) payload.sha256 = patch.sha256;
    if (patch.position !== undefined) payload.position = patch.position;
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.error !== undefined) payload.error = patch.error;

    const { data, error } = await this.client
      .from("product_media_assets")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return rowToAsset(data as Row);
  }
}
