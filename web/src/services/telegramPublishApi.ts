export class PublishTelegramApiError extends Error {
  readonly code: string;
  readonly detail?: string;

  constructor(message: string, code: string, detail?: string) {
    super(message);
    this.name = "PublishTelegramApiError";
    this.code = code;
    this.detail = detail;
  }
}

export type PublishTelegramResponse = {
  ok: true;
  messageId: number;
  chatId: string | number;
  messageIds?: number[];
  mediaGroupId?: string | null;
};

export async function publishToTelegram(input: {
  product: {
    id: string;
    name: string;
    landedCost?: number | null;
    calculatedPrice?: number | null;
    sellingPrice?: number | null;
    currency?: string | null;
    sizes: string[];
    colors: string[];
    primaryImage: string | null;
    images: string[];
  };
  approvalStatus: "pending" | "approved" | "rejected";
  caption: string;
}): Promise<PublishTelegramResponse> {
  const response = await fetch("/api/telegram/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      product: {
        id: input.product.id,
        name: input.product.name,
        landedCost: input.product.landedCost ?? input.product.calculatedPrice ?? null,
        calculatedPrice:
          input.product.calculatedPrice ?? input.product.landedCost ?? null,
        sellingPrice: input.product.sellingPrice ?? null,
        currency: input.product.currency ?? "ETB",
        sizes: input.product.sizes,
        colors: input.product.colors,
        primaryImage: input.product.primaryImage,
        images: input.product.images,
      },
      approvalStatus: input.approvalStatus,
      caption: input.caption,
    }),
  });

  const data = (await response.json().catch(() => null)) as
    | PublishTelegramResponse
    | { error?: string; code?: string; detail?: string }
    | null;

  if (!response.ok) {
    throw new PublishTelegramApiError(
      data && "error" in data && typeof data.error === "string" && data.error.trim()
        ? data.error
        : "Unable to post to Telegram. Please try again.",
      data && "code" in data && typeof data.code === "string"
        ? data.code
        : "publish_failed",
      data && "detail" in data && typeof data.detail === "string"
        ? data.detail
        : undefined,
    );
  }

  if (!data || !("ok" in data) || !data.ok || typeof data.messageId !== "number") {
    throw new PublishTelegramApiError(
      "Unable to post to Telegram. Please try again.",
      "malformed_response",
    );
  }

  return data;
}
