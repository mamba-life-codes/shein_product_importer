import {
  DEFAULT_PRICING_SETTINGS,
  type PricingSettings,
} from "./defaults.js";

/**
 * In-memory pricing settings. Swap persistence later without changing callers.
 */
export class PricingSettingsService {
  private settings: PricingSettings;

  constructor(initial: PricingSettings = DEFAULT_PRICING_SETTINGS) {
    this.settings = { ...initial };
  }

  get(): PricingSettings {
    return { ...this.settings };
  }

  update(patch: Partial<PricingSettings>): PricingSettings {
    if (
      typeof patch.shipmentMultiplier === "number" &&
      Number.isFinite(patch.shipmentMultiplier) &&
      patch.shipmentMultiplier > 0
    ) {
      this.settings.shipmentMultiplier = patch.shipmentMultiplier;
    }
    return this.get();
  }

  replace(settings: PricingSettings): PricingSettings {
    this.settings = { ...settings };
    return this.get();
  }
}

let sharedPricingSettings: PricingSettingsService | null = null;

export function getPricingSettingsService(): PricingSettingsService {
  if (!sharedPricingSettings) {
    sharedPricingSettings = new PricingSettingsService();
  }
  return sharedPricingSettings;
}

/** Test helper — reset singleton. */
export function resetPricingSettingsService(
  initial?: PricingSettings,
): PricingSettingsService {
  sharedPricingSettings = new PricingSettingsService(initial);
  return sharedPricingSettings;
}
