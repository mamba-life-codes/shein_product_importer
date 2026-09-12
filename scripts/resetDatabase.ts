/**
 * Development-only Supabase data reset.
 *
 * Clears application-generated rows and (best-effort) storage objects.
 * Does NOT drop tables, migrations, buckets, or settings rows.
 *
 * Usage:
 *   RESET_DATABASE_CONFIRM=YES npm run db:reset
 *
 * Blocked when NODE_ENV=production.
 */
import "dotenv/config";
import { rm } from "node:fs/promises";
import path from "node:path";
import {
  createSupabaseAdmin,
} from "../src/db/supabaseClient.js";
import { PRODUCT_MEDIA_BUCKET } from "../src/media/ProductMediaStorage.js";
import { TIKTOK_STORAGE_BUCKET } from "../src/tiktok/storage/TikTokAssetStorage.js";

const CONFIRM_VALUE = "YES";

/** Tables that hold product/content data (settings tables are intentionally omitted). */
const CONTENT_TABLES_DELETE_ORDER = [
  // TikTok contents reference plans — clear contents first
  "tiktok_contents",
  "tiktok_content_plans",
  // Cascades: product_variants, product_images, product_events, product_media_assets
  "products",
] as const;

export function assertResetAllowed(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === "production") {
    throw new Error(
      "db:reset is blocked when NODE_ENV=production. Refusing to wipe data.",
    );
  }
  if (env.RESET_DATABASE_CONFIRM !== CONFIRM_VALUE) {
    throw new Error(
      `Refusing to reset. Re-run with RESET_DATABASE_CONFIRM=${CONFIRM_VALUE}`,
    );
  }
  if (!env.SUPABASE_URL?.trim() || !env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for db:reset.",
    );
  }
}

async function deleteAllRows(
  client: ReturnType<typeof createSupabaseAdmin>,
  table: string,
): Promise<number> {
  // Match every row without depending on a sentinel id type (text vs uuid).
  const { data, error } = await client
    .from(table)
    .delete()
    .gte("created_at", "1970-01-01T00:00:00.000Z")
    .select("id");
  if (error) {
    throw new Error(`Failed to clear "${table}": ${error.message}`);
  }
  return data?.length ?? 0;
}

async function listStoragePathsRecursive(
  client: ReturnType<typeof createSupabaseAdmin>,
  bucket: string,
  prefix = "",
): Promise<string[]> {
  const { data, error } = await client.storage.from(bucket).list(prefix, {
    limit: 1000,
    offset: 0,
  });
  if (error) {
    throw new Error(
      `Failed to list storage bucket "${bucket}" at "${prefix || "/"}": ${error.message}`,
    );
  }

  const paths: string[] = [];
  for (const item of data ?? []) {
    const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
    // Folders typically have null id / no metadata in Storage list responses.
    const isFolder = item.id === null || item.metadata == null;
    if (isFolder) {
      paths.push(...(await listStoragePathsRecursive(client, bucket, fullPath)));
    } else {
      paths.push(fullPath);
    }
  }
  return paths;
}

async function emptyStorageBucket(
  client: ReturnType<typeof createSupabaseAdmin>,
  bucket: string,
): Promise<{ removed: number; skipped?: string }> {
  let paths: string[];
  try {
    paths = await listStoragePathsRecursive(client, bucket);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { removed: 0, skipped: message };
  }

  if (paths.length === 0) {
    return { removed: 0 };
  }

  let removed = 0;
  const chunkSize = 100;
  for (let i = 0; i < paths.length; i += chunkSize) {
    const chunk = paths.slice(i, i + chunkSize);
    const { error } = await client.storage.from(bucket).remove(chunk);
    if (error) {
      return {
        removed,
        skipped: `Partial failure removing from "${bucket}": ${error.message}`,
      };
    }
    removed += chunk.length;
  }
  return { removed };
}

async function clearLocalDevMediaDirs(): Promise<string[]> {
  const cleared: string[] = [];
  const dirs = [
    path.resolve("data/product-media"),
    path.resolve("data/tiktok-renders"),
  ];
  for (const dir of dirs) {
    try {
      await rm(dir, { recursive: true, force: true });
      cleared.push(dir);
    } catch {
      // ignore missing / unreadable local dirs
    }
  }
  return cleared;
}

export async function resetDevelopmentDatabase(): Promise<void> {
  assertResetAllowed();

  const client = createSupabaseAdmin();
  console.log("db:reset — starting development data wipe…");
  console.log(`Supabase: ${process.env.SUPABASE_URL}`);

  for (const table of CONTENT_TABLES_DELETE_ORDER) {
    const count = await deleteAllRows(client, table);
    console.log(`  cleared ${table}: ${count} row(s)`);
  }

  console.log("  preserving: categories, pricing_settings, social_content_settings, tiktok_brand_settings");
  console.log("  preserving: tables, migrations, storage buckets");

  const media = await emptyStorageBucket(client, PRODUCT_MEDIA_BUCKET);
  if (media.skipped) {
    console.warn(`  storage ${PRODUCT_MEDIA_BUCKET}: skipped — ${media.skipped}`);
  } else {
    console.log(`  storage ${PRODUCT_MEDIA_BUCKET}: removed ${media.removed} object(s)`);
  }

  const tiktok = await emptyStorageBucket(client, TIKTOK_STORAGE_BUCKET);
  if (tiktok.skipped) {
    console.warn(`  storage ${TIKTOK_STORAGE_BUCKET}: skipped — ${tiktok.skipped}`);
  } else {
    console.log(`  storage ${TIKTOK_STORAGE_BUCKET}: removed ${tiktok.removed} object(s)`);
  }

  const local = await clearLocalDevMediaDirs();
  if (local.length > 0) {
    console.log(`  local media dirs cleared: ${local.join(", ")}`);
  }

  console.log("db:reset — done. Settings and schema are intact.");
  console.log("You can now start the server and import a fresh SHEIN link.");
}

const isMain =
  process.argv[1]?.includes("resetDatabase") ||
  process.argv[1]?.endsWith("resetDatabase.ts") ||
  process.argv[1]?.endsWith("resetDatabase.js");

if (isMain) {
  resetDevelopmentDatabase().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
