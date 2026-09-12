export class PublishInstagramApiError extends Error {
  readonly code: string;
  readonly detail?: string;

  constructor(message: string, code: string, detail?: string) {
    super(message);
    this.name = "PublishInstagramApiError";
    this.code = code;
    this.detail = detail;
  }
}

export type PublishInstagramResponse = {
  ok: true;
  mediaId: string;
  creationId?: string | null;
  imageCount: number;
  mode: "single" | "carousel";
};

export async function publishToInstagram(input: {
  product: {
    id: string;
    name: string;
    primaryImage: string | null;
    images: string[];
  };
  approvalStatus: "pending" | "approved" | "rejected";
  caption: string;
}): Promise<PublishInstagramResponse> {
  const response = await fetch("/api/instagram/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      product: {
        id: input.product.id,
        name: input.product.name,
        primaryImage: input.product.primaryImage,
        images: input.product.images,
      },
      approvalStatus: input.approvalStatus,
      caption: input.caption,
    }),
  });

  const data = (await response.json().catch(() => null)) as
    | PublishInstagramResponse
    | { error?: string; code?: string; detail?: string }
    | null;

  if (!response.ok) {
    throw new PublishInstagramApiError(
      data && "error" in data && typeof data.error === "string" && data.error.trim()
        ? data.error
        : "Unable to post to Instagram. Please try again.",
      data && "code" in data && typeof data.code === "string"
        ? data.code
        : "publish_failed",
      data && "detail" in data && typeof data.detail === "string"
        ? data.detail
        : undefined,
    );
  }

  if (
    !data ||
    !("ok" in data) ||
    !data.ok ||
    typeof data.mediaId !== "string"
  ) {
    throw new PublishInstagramApiError(
      "Unable to post to Instagram. Please try again.",
      "malformed_response",
    );
  }

  return data;
}

export type InstagramStatusResponse = {
  configured: boolean;
  status: "connected" | "not_connected";
  businessAccountIdHint: string | null;
  note?: string;
};

export async function fetchInstagramStatus(): Promise<InstagramStatusResponse> {
  const response = await fetch("/api/instagram/status");
  if (!response.ok) {
    return {
      configured: false,
      status: "not_connected",
      businessAccountIdHint: null,
    };
  }
  const data = (await response.json()) as Partial<InstagramStatusResponse>;
  return {
    configured: Boolean(data.configured),
    status: data.configured ? "connected" : "not_connected",
    businessAccountIdHint:
      typeof data.businessAccountIdHint === "string"
        ? data.businessAccountIdHint
        : null,
    note: data.note,
  };
}
