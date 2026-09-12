import {
  DEFAULT_SOCIAL_CONTENT_SETTINGS,
  type SocialContentSettings,
} from "./defaults.js";

/**
 * In-memory social/Telegram branding settings.
 */
export class SocialContentSettingsService {
  private settings: SocialContentSettings;

  constructor(initial: SocialContentSettings = DEFAULT_SOCIAL_CONTENT_SETTINGS) {
    this.settings = { ...initial };
  }

  get(): SocialContentSettings {
    return { ...this.settings };
  }

  update(patch: Partial<SocialContentSettings>): SocialContentSettings {
    this.settings = {
      ...this.settings,
      ...normalizeSocialPatch(patch, this.settings),
    };
    return this.get();
  }

  replace(settings: SocialContentSettings): SocialContentSettings {
    this.settings = { ...settings };
    return this.get();
  }
}

function normalizeSocialPatch(
  patch: Partial<SocialContentSettings>,
  current: SocialContentSettings,
): SocialContentSettings {
  const next = { ...current };
  if (typeof patch.telegramUsername === "string") {
    next.telegramUsername = patch.telegramUsername.trim();
  }
  if (typeof patch.phone1 === "string") {
    next.phone1 = patch.phone1.trim();
  }
  if (typeof patch.phone2 === "string") {
    next.phone2 = patch.phone2.trim();
  }
  if (typeof patch.availableOnHandText === "string") {
    next.availableOnHandText = patch.availableOnHandText.trim();
  }
  if (typeof patch.saleText === "string") {
    next.saleText = patch.saleText.trim();
  }
  if (typeof patch.qualityText === "string") {
    next.qualityText = patch.qualityText.trim();
  }
  if (typeof patch.closingText === "string") {
    next.closingText = patch.closingText.trim();
  }
  return next;
}

let sharedSocialContentSettings: SocialContentSettingsService | null = null;

export function getSocialContentSettingsService(): SocialContentSettingsService {
  if (!sharedSocialContentSettings) {
    sharedSocialContentSettings = new SocialContentSettingsService();
  }
  return sharedSocialContentSettings;
}

export function resetSocialContentSettingsService(
  initial?: SocialContentSettings,
): SocialContentSettingsService {
  sharedSocialContentSettings = new SocialContentSettingsService(initial);
  return sharedSocialContentSettings;
}
