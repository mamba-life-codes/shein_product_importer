import {
  DEFAULT_PRICING_SETTINGS,
  type PricingSettings,
} from "../settings/defaults.js";
import type { PricingSettingsRepository } from "./types.js";

export class InMemoryPricingSettingsRepository
  implements PricingSettingsRepository
{
  private settings: PricingSettings | null = null;

  async get(): Promise<PricingSettings> {
    if (!this.settings) {
      this.settings = { ...DEFAULT_PRICING_SETTINGS };
    }
    return { ...this.settings };
  }

  async save(settings: PricingSettings): Promise<PricingSettings> {
    this.settings = { ...settings };
    return this.get();
  }

  clear(): void {
    this.settings = null;
  }
}
