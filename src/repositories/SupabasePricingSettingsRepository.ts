import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import {
  DEFAULT_PRICING_SETTINGS,
  type PricingSettings,
} from "../settings/defaults.js";
import type { PricingSettingsRepository } from "./types.js";

function dbUnavailable(cause: unknown): Error {
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new Error(`Database unavailable. Settings were not saved. ${detail}`);
}

export class SupabasePricingSettingsRepository
  implements PricingSettingsRepository
{
  constructor(private readonly client: SupabaseAdminClient) {}

  async get(): Promise<PricingSettings> {
    const { data, error } = await this.client
      .from("pricing_settings")
      .select("shipment_multiplier")
      .eq("id", "default")
      .maybeSingle();
    if (error) {
      throw dbUnavailable(error);
    }
    if (!data) {
      return { ...DEFAULT_PRICING_SETTINGS };
    }
    return {
      shipmentMultiplier: Number(
        (data as { shipment_multiplier: number }).shipment_multiplier,
      ),
    };
  }

  async save(settings: PricingSettings): Promise<PricingSettings> {
    const { error } = await this.client.from("pricing_settings").upsert(
      {
        id: "default",
        shipment_multiplier: settings.shipmentMultiplier,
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
