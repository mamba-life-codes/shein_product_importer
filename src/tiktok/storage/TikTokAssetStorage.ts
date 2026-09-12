import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SupabaseAdminClient } from "../../db/supabaseClient.js";

export const TIKTOK_STORAGE_BUCKET = "tiktok-content";

export interface TikTokAssetStorage {
  saveSlidePng(input: {
    contentId: string;
    slideId: string;
    png: Buffer;
  }): Promise<{ path: string; publicUrl: string }>;
  getSlidePng(storagePath: string): Promise<Buffer | null>;
  deleteContentAssets(contentId: string): Promise<void>;
}

/**
 * Local filesystem storage for memory/dev mode.
 * Served via GET /api/tiktok/assets/*
 */
export class LocalTikTokAssetStorage implements TikTokAssetStorage {
  constructor(
    private readonly rootDir = path.resolve("data/tiktok-renders"),
    private readonly publicBasePath = "/api/tiktok/assets",
  ) {}

  async saveSlidePng(input: {
    contentId: string;
    slideId: string;
    png: Buffer;
  }): Promise<{ path: string; publicUrl: string }> {
    const dir = path.join(this.rootDir, input.contentId);
    await mkdir(dir, { recursive: true });
    const filename = `${input.slideId}.png`;
    const full = path.join(dir, filename);
    await writeFile(full, input.png);
    const storagePath = `${input.contentId}/${filename}`;
    return {
      path: storagePath,
      publicUrl: `${this.publicBasePath}/${storagePath}`,
    };
  }

  async getSlidePng(storagePath: string): Promise<Buffer | null> {
    const safe = storagePath.replace(/\.\./g, "");
    try {
      return await readFile(path.join(this.rootDir, safe));
    } catch {
      return null;
    }
  }

  async deleteContentAssets(contentId: string): Promise<void> {
    const dir = path.join(this.rootDir, contentId);
    try {
      const { readdir, rm } = await import("node:fs/promises");
      const files = await readdir(dir);
      await Promise.all(
        files.map((f) => unlink(path.join(dir, f)).catch(() => undefined)),
      );
      await rm(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

/**
 * Supabase Storage-backed assets (public bucket).
 */
export class SupabaseTikTokAssetStorage implements TikTokAssetStorage {
  constructor(private readonly client: SupabaseAdminClient) {}

  async saveSlidePng(input: {
    contentId: string;
    slideId: string;
    png: Buffer;
  }): Promise<{ path: string; publicUrl: string }> {
    const storagePath = `${input.contentId}/${input.slideId}.png`;
    const { error } = await this.client.storage
      .from(TIKTOK_STORAGE_BUCKET)
      .upload(storagePath, input.png, {
        contentType: "image/png",
        upsert: true,
      });
    if (error) {
      throw new Error(`Failed to upload TikTok slide: ${error.message}`);
    }
    const { data } = this.client.storage
      .from(TIKTOK_STORAGE_BUCKET)
      .getPublicUrl(storagePath);
    return { path: storagePath, publicUrl: data.publicUrl };
  }

  async getSlidePng(storagePath: string): Promise<Buffer | null> {
    const { data, error } = await this.client.storage
      .from(TIKTOK_STORAGE_BUCKET)
      .download(storagePath);
    if (error || !data) {
      return null;
    }
    const ab = await data.arrayBuffer();
    return Buffer.from(ab);
  }

  async deleteContentAssets(contentId: string): Promise<void> {
    const { data, error } = await this.client.storage
      .from(TIKTOK_STORAGE_BUCKET)
      .list(contentId);
    if (error || !data || data.length === 0) {
      return;
    }
    const paths = data.map((f) => `${contentId}/${f.name}`);
    await this.client.storage.from(TIKTOK_STORAGE_BUCKET).remove(paths);
  }
}
