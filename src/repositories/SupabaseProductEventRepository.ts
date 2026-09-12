import type { SupabaseAdminClient } from "../db/supabaseClient.js";
import type {
  ProductEventRepository,
  ProductEventType,
} from "./types.js";

/**
 * Best-effort event logger. Callers should catch failures so core workflows
 * are not blocked by analytics persistence.
 */
export class SupabaseProductEventRepository implements ProductEventRepository {
  constructor(private readonly client: SupabaseAdminClient) {}

  async record(
    productId: string,
    eventType: ProductEventType,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    const { error } = await this.client.from("product_events").insert({
      product_id: productId,
      event_type: eventType,
      metadata,
    });
    if (error) {
      throw new Error(
        `Failed to record product event "${eventType}" for ${productId}: ${error.message}`,
      );
    }
  }
}
