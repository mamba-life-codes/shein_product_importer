import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import type { TikTokBrandSettings } from "../tiktok/types.js";
import { DEFAULT_TIKTOK_BRAND_SETTINGS } from "../settings/TikTokBrandSettingsService.js";
import type { TikTokBrandSettingsRepository } from "./tiktokTypes.js";

type BrandRow = {
  id: number;
  brand_name: string;
  logo_url: string | null;
  primary_color: string;
  secondary_color: string;
  font_family: string;
  watermark_enabled?: boolean | null;
};

function rowToSettings(row: BrandRow | null): TikTokBrandSettings {
  if (!row) {
    return { ...DEFAULT_TIKTOK_BRAND_SETTINGS };
  }
  return {
    brandName: row.brand_name,
    watermarkEnabled:
      typeof row.watermark_enabled === "boolean"
        ? row.watermark_enabled
        : DEFAULT_TIKTOK_BRAND_SETTINGS.watermarkEnabled,
    logoUrl: row.logo_url,
    primaryColor: row.primary_color,
    secondaryColor: row.secondary_color,
    fontFamily: row.font_family,
  };
}

export class SupabaseTikTokBrandSettingsRepository
  implements TikTokBrandSettingsRepository
{
  constructor(private readonly client: SupabaseAdminClient) {}

  async get(): Promise<TikTokBrandSettings> {
    const { data, error } = await this.client
      .from("tiktok_brand_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return rowToSettings(data as BrandRow | null);
  }

  async save(settings: TikTokBrandSettings): Promise<TikTokBrandSettings> {
    const { data, error } = await this.client
      .from("tiktok_brand_settings")
      .upsert(
        {
          id: 1,
          brand_name: settings.brandName,
          watermark_enabled: settings.watermarkEnabled,
          logo_url: settings.logoUrl,
          primary_color: settings.primaryColor,
          secondary_color: settings.secondaryColor,
          font_family: settings.fontFamily,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      )
      .select("*")
      .single();
    if (error) {
      throw new Error(`Database unavailable. ${error.message}`);
    }
    return rowToSettings(data as BrandRow);
  }
}
