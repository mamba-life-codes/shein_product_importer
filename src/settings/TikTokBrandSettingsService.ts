import type { TikTokBrandSettings } from "../tiktok/types.js";

export type { TikTokBrandSettings };

export const DEFAULT_TIKTOK_BRAND_SETTINGS: TikTokBrandSettings = {
  brandName: "Lee Eva's",
  watermarkEnabled: true,
  logoUrl: null,
  primaryColor: "#1c1917",
  secondaryColor: "#fafaf9",
  fontFamily: "Georgia, 'Times New Roman', serif",
};

export class TikTokBrandSettingsService {
  private settings: TikTokBrandSettings = {
    ...DEFAULT_TIKTOK_BRAND_SETTINGS,
  };

  get(): TikTokBrandSettings {
    return { ...this.settings };
  }

  update(patch: Partial<TikTokBrandSettings>): TikTokBrandSettings {
    this.settings = {
      ...this.settings,
      ...patch,
      brandName:
        typeof patch.brandName === "string" && patch.brandName.trim()
          ? patch.brandName.trim()
          : this.settings.brandName,
      watermarkEnabled:
        typeof patch.watermarkEnabled === "boolean"
          ? patch.watermarkEnabled
          : this.settings.watermarkEnabled,
      primaryColor:
        typeof patch.primaryColor === "string" && patch.primaryColor.trim()
          ? patch.primaryColor.trim()
          : this.settings.primaryColor,
      secondaryColor:
        typeof patch.secondaryColor === "string" && patch.secondaryColor.trim()
          ? patch.secondaryColor.trim()
          : this.settings.secondaryColor,
      fontFamily:
        typeof patch.fontFamily === "string" && patch.fontFamily.trim()
          ? patch.fontFamily.trim()
          : this.settings.fontFamily,
      logoUrl:
        patch.logoUrl === undefined
          ? this.settings.logoUrl
          : patch.logoUrl && String(patch.logoUrl).trim()
            ? String(patch.logoUrl).trim()
            : null,
    };
    return this.get();
  }

  replace(settings: TikTokBrandSettings): TikTokBrandSettings {
    this.settings = {
      ...DEFAULT_TIKTOK_BRAND_SETTINGS,
      ...settings,
      watermarkEnabled:
        typeof settings.watermarkEnabled === "boolean"
          ? settings.watermarkEnabled
          : DEFAULT_TIKTOK_BRAND_SETTINGS.watermarkEnabled,
    };
    return this.get();
  }
}

let shared: TikTokBrandSettingsService | null = null;

export function getTikTokBrandSettingsService(): TikTokBrandSettingsService {
  if (!shared) {
    shared = new TikTokBrandSettingsService();
  }
  return shared;
}

export function resetTikTokBrandSettingsServiceForTest(): void {
  shared = null;
}
