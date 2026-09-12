import type { TikTokBrandSettings } from "../tiktok/types.js";
import { DEFAULT_TIKTOK_BRAND_SETTINGS } from "../settings/TikTokBrandSettingsService.js";
import type { TikTokBrandSettingsRepository } from "./tiktokTypes.js";

export class InMemoryTikTokBrandSettingsRepository
  implements TikTokBrandSettingsRepository
{
  private settings: TikTokBrandSettings = {
    ...DEFAULT_TIKTOK_BRAND_SETTINGS,
  };

  async get(): Promise<TikTokBrandSettings> {
    return { ...this.settings };
  }

  async save(settings: TikTokBrandSettings): Promise<TikTokBrandSettings> {
    this.settings = { ...settings };
    return this.get();
  }
}
