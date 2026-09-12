import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import {
  DEFAULT_SOCIAL_CONTENT_SETTINGS,
  type SocialContentSettings,
} from "../settings/defaults.js";
import type { SocialContentSettingsRepository } from "./types.js";

function dbUnavailable(cause: unknown): Error {
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new Error(`Database unavailable. Settings were not saved. ${detail}`);
}

type SocialRow = {
  telegram_username: string | null;
  phone1: string | null;
  phone2: string | null;
  available_on_hand_text: string | null;
  sale_text: string | null;
  quality_text: string | null;
  closing_text: string | null;
};

function rowToSettings(row: SocialRow): SocialContentSettings {
  return {
    telegramUsername:
      row.telegram_username ?? DEFAULT_SOCIAL_CONTENT_SETTINGS.telegramUsername,
    phone1: row.phone1 ?? DEFAULT_SOCIAL_CONTENT_SETTINGS.phone1,
    phone2: row.phone2 ?? DEFAULT_SOCIAL_CONTENT_SETTINGS.phone2,
    availableOnHandText:
      row.available_on_hand_text ??
      DEFAULT_SOCIAL_CONTENT_SETTINGS.availableOnHandText,
    saleText: row.sale_text ?? DEFAULT_SOCIAL_CONTENT_SETTINGS.saleText,
    qualityText: row.quality_text ?? DEFAULT_SOCIAL_CONTENT_SETTINGS.qualityText,
    closingText: row.closing_text ?? DEFAULT_SOCIAL_CONTENT_SETTINGS.closingText,
  };
}

export class SupabaseSocialContentSettingsRepository
  implements SocialContentSettingsRepository
{
  constructor(private readonly client: SupabaseAdminClient) {}

  async get(): Promise<SocialContentSettings> {
    const { data, error } = await this.client
      .from("social_content_settings")
      .select(
        "telegram_username,phone1,phone2,available_on_hand_text,sale_text,quality_text,closing_text",
      )
      .eq("id", "default")
      .maybeSingle();
    if (error) {
      throw dbUnavailable(error);
    }
    if (!data) {
      return { ...DEFAULT_SOCIAL_CONTENT_SETTINGS };
    }
    return rowToSettings(data as SocialRow);
  }

  async save(settings: SocialContentSettings): Promise<SocialContentSettings> {
    const { error } = await this.client.from("social_content_settings").upsert(
      {
        id: "default",
        telegram_username: settings.telegramUsername,
        phone1: settings.phone1,
        phone2: settings.phone2,
        available_on_hand_text: settings.availableOnHandText,
        sale_text: settings.saleText,
        quality_text: settings.qualityText,
        closing_text: settings.closingText,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    if (error) {
      throw dbUnavailable(error);
    }
    return { ...settings };
  }
}
