import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import type { CategoryConfig } from "../settings/defaults.js";
import type { CategoryRepository } from "./types.js";

function dbUnavailable(cause: unknown): Error {
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new Error(`Database unavailable. Settings were not saved. ${detail}`);
}

type CategoryRow = {
  id: string;
  name: string;
  enabled: boolean;
  fee: number;
};

export class SupabaseCategoryRepository implements CategoryRepository {
  constructor(private readonly client: SupabaseAdminClient) {}

  async list(): Promise<CategoryConfig[]> {
    const { data, error } = await this.client
      .from("categories")
      .select("id,name,enabled,fee")
      .order("created_at", { ascending: true });
    if (error) {
      throw dbUnavailable(error);
    }
    return ((data ?? []) as CategoryRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      enabled: row.enabled,
      fee: Number(row.fee),
    }));
  }

  async replaceAll(categories: CategoryConfig[]): Promise<CategoryConfig[]> {
    const now = new Date().toISOString();
    if (categories.length > 0) {
      const { error } = await this.client.from("categories").upsert(
        categories.map((c) => ({
          id: c.id,
          name: c.name,
          enabled: c.enabled,
          fee: c.fee,
          updated_at: now,
        })),
        { onConflict: "id" },
      );
      if (error) {
        throw dbUnavailable(error);
      }
    }

    const keepIds = new Set(categories.map((c) => c.id));
    const existing = await this.list();
    const toRemove = existing.filter((c) => !keepIds.has(c.id)).map((c) => c.id);
    if (toRemove.length > 0) {
      const { error: delError } = await this.client
        .from("categories")
        .delete()
        .in("id", toRemove);
      if (delError) {
        throw dbUnavailable(delError);
      }
    }

    return this.list();
  }

  async upsert(category: CategoryConfig): Promise<CategoryConfig> {
    const { error } = await this.client.from("categories").upsert(
      {
        id: category.id,
        name: category.name,
        enabled: category.enabled,
        fee: category.fee,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    if (error) {
      throw dbUnavailable(error);
    }
    return { ...category };
  }

  async remove(id: string): Promise<void> {
    const { error } = await this.client.from("categories").delete().eq("id", id);
    if (error) {
      throw dbUnavailable(error);
    }
  }
}
