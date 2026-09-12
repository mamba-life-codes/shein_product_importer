import {
  DEFAULT_SOCIAL_CONTENT_SETTINGS,
  type SocialContentSettings,
} from "../settings/defaults.js";
import type { SocialContentSettingsRepository } from "./types.js";

export class InMemorySocialContentSettingsRepository
  implements SocialContentSettingsRepository
{
  private settings: SocialContentSettings | null = null;

  async get(): Promise<SocialContentSettings> {
    if (!this.settings) {
      this.settings = { ...DEFAULT_SOCIAL_CONTENT_SETTINGS };
    }
    return { ...this.settings };
  }

  async save(settings: SocialContentSettings): Promise<SocialContentSettings> {
    this.settings = { ...settings };
    return this.get();
  }

  clear(): void {
    this.settings = null;
  }
}
