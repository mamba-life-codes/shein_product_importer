import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SupabaseAdminClient } from "../db/supabaseClient.js";

export const PRODUCT_MEDIA_BUCKET = "product-media";

export type UploadedProductMedia = {
  storagePath: string;
  publicUrl: string;
};

export interface ProductMediaStorage {
  upload(input: {
    productId: string;
    sha256: string;
    buffer: Buffer;
    contentType: string;
    extension: string;
  }): Promise<UploadedProductMedia>;
  exists(storagePath: string): Promise<boolean>;
}

export class LocalProductMediaStorage implements ProductMediaStorage {
  constructor(
    private readonly rootDir = path.resolve("data/product-media"),
    private readonly publicBasePath = "/api/product-media",
  ) {}

  async upload(input: {
    productId: string;
    sha256: string;
    buffer: Buffer;
    contentType: string;
    extension: string;
  }): Promise<UploadedProductMedia> {
    const dir = path.join(this.rootDir, "products", input.productId);
    await mkdir(dir, { recursive: true });
    const filename = `${input.sha256}.${input.extension}`;
    const full = path.join(dir, filename);
    await writeFile(full, input.buffer);
    const storagePath = `products/${input.productId}/${filename}`;
    return {
      storagePath,
      publicUrl: `${this.publicBasePath}/${storagePath}`,
    };
  }

  async exists(storagePath: string): Promise<boolean> {
    const safe = storagePath.replace(/\.\./g, "");
    try {
      await readFile(path.join(this.rootDir, safe));
      return true;
    } catch {
      return false;
    }
  }

  async read(storagePath: string): Promise<Buffer | null> {
    const safe = storagePath.replace(/\.\./g, "");
    try {
      return await readFile(path.join(this.rootDir, safe));
    } catch {
      return null;
    }
  }
}

export class SupabaseProductMediaStorage implements ProductMediaStorage {
  constructor(private readonly client: SupabaseAdminClient) {}

  async upload(input: {
    productId: string;
    sha256: string;
    buffer: Buffer;
    contentType: string;
    extension: string;
  }): Promise<UploadedProductMedia> {
    const storagePath = `products/${input.productId}/${input.sha256}.${input.extension}`;
    const { error } = await this.client.storage
      .from(PRODUCT_MEDIA_BUCKET)
      .upload(storagePath, input.buffer, {
        contentType: input.contentType,
        upsert: true,
      });
    if (error) {
      throw new Error(`Unable to upload product image: ${error.message}`);
    }
    const { data } = this.client.storage
      .from(PRODUCT_MEDIA_BUCKET)
      .getPublicUrl(storagePath);
    return { storagePath, publicUrl: data.publicUrl };
  }

  async exists(storagePath: string): Promise<boolean> {
    const folder = storagePath.split("/").slice(0, -1).join("/");
    const name = storagePath.split("/").pop();
    if (!name) return false;
    const { data, error } = await this.client.storage
      .from(PRODUCT_MEDIA_BUCKET)
      .list(folder);
    if (error || !data) return false;
    return data.some((f) => f.name === name);
  }
}

export function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function extensionForContentType(contentType: string): string {
  const lower = contentType.toLowerCase();
  if (lower.includes("png")) return "png";
  if (lower.includes("webp")) return "webp";
  if (lower.includes("gif")) return "gif";
  return "jpg";
}
