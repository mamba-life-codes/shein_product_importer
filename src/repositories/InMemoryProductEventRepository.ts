import type {
  ProductEventRepository,
  ProductEventType,
} from "./types.js";

export type RecordedProductEvent = {
  productId: string;
  eventType: ProductEventType;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export class InMemoryProductEventRepository implements ProductEventRepository {
  readonly events: RecordedProductEvent[] = [];
  failNext = false;

  async record(
    productId: string,
    eventType: ProductEventType,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("Event persistence failed (simulated).");
    }
    this.events.push({
      productId,
      eventType,
      metadata: { ...metadata },
      createdAt: new Date().toISOString(),
    });
  }

  clear(): void {
    this.events.length = 0;
    this.failNext = false;
  }
}
