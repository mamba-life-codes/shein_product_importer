import { randomUUID } from "node:crypto";
import type { ProductMediaAssetRepository } from "../repositories/productMediaTypes.js";
import { downloadProductImage } from "./downloadProductImage.js";
import {
  extensionForContentType,
  sha256Hex,
  type ProductMediaStorage,
} from "./ProductMediaStorage.js";
import { selectOriginalProductImages } from "./selectOriginalProductImages.js";
import type { ProductMediaAsset } from "./types.js";

/**
 * Best-effort: download source images and store stable assets.
 * Does not throw for individual image failures — records failed rows.
 */
export async function cacheProductMedia(input: {
  product: {
    id: string;
    primaryImage?: string | null;
    images?: string[];
  };
  mediaRepo: ProductMediaAssetRepository;
  storage: ProductMediaStorage;
  maxImages?: number;
  fetchImpl?: typeof fetch;
}): Promise<ProductMediaAsset[]> {
  const sources = selectOriginalProductImages(
    input.product,
    input.maxImages ?? 10,
  );
  const results: ProductMediaAsset[] = [];

  for (let position = 0; position < sources.length; position += 1) {
    const sourceUrl = sources[position]!;
    const existing = await input.mediaRepo.findByProductAndSourceUrl(
      input.product.id,
      sourceUrl,
    );
    if (existing?.status === "ready" && existing.publicUrl) {
      results.push(existing);
      continue;
    }

    const now = new Date().toISOString();
    let row =
      existing ??
      (await input.mediaRepo.upsert({
        id: randomUUID(),
        productId: input.product.id,
        sourceUrl,
        storagePath: null,
        publicUrl: null,
        contentType: null,
        width: null,
        height: null,
        fileSize: null,
        sha256: null,
        position,
        status: "pending",
        error: null,
        createdAt: now,
        updatedAt: now,
      }));

    try {
      const downloaded = await downloadProductImage(sourceUrl, {
        fetchImpl: input.fetchImpl,
      });
      const sha256 = sha256Hex(downloaded.buffer);
      const reused = await input.mediaRepo.findReadyBySha256(sha256);
      if (reused?.publicUrl && reused.storagePath) {
        row = await input.mediaRepo.update(row.id, {
          storagePath: reused.storagePath,
          publicUrl: reused.publicUrl,
          contentType: reused.contentType ?? downloaded.contentType,
          fileSize: downloaded.buffer.length,
          sha256,
          position,
          status: "ready",
          error: null,
        });
        results.push(row);
        continue;
      }

      const uploaded = await input.storage.upload({
        productId: input.product.id,
        sha256,
        buffer: downloaded.buffer,
        contentType: downloaded.contentType,
        extension: extensionForContentType(downloaded.contentType),
      });

      row = await input.mediaRepo.update(row.id, {
        storagePath: uploaded.storagePath,
        publicUrl: uploaded.publicUrl,
        contentType: downloaded.contentType,
        fileSize: downloaded.buffer.length,
        sha256,
        position,
        status: "ready",
        error: null,
      });
      results.push(row);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to download product image";
      row = await input.mediaRepo.update(row.id, {
        status: "failed",
        error: message,
        position,
      });
      results.push(row);
    }
  }

  return results;
}
