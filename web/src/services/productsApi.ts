import type { ReviewProduct } from "../types/product";

export class ProductsApiError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "ProductsApiError";
    this.code = code;
  }
}

export type ProductPatchPayload = {
  approvalStatus?: ReviewProduct["approvalStatus"];
  finalCategory?: string | null;
  aiCategory?: string | null;
  aiConfidence?: number | null;
  aiReason?: string | null;
  landedCost?: number | null;
  published?: boolean;
  postingStatus?: ReviewProduct["postingStatus"];
  socialContent?: {
    title: string;
    body: string;
    caption: string;
  } | null;
  generatedContent?: {
    title: string;
    body: string;
    caption: string;
  } | null;
  telegramPost?: ReviewProduct["telegramPost"];
  instagramPublished?: boolean;
  instagramPostingStatus?: ReviewProduct["instagramPostingStatus"];
  instagramMediaId?: string | null;
  instagramPublishedAt?: string | null;
  instagramError?: string | null;
};

async function parseError(
  response: Response,
): Promise<ProductsApiError> {
  const data = (await response.json().catch(() => null)) as {
    error?: string;
    code?: string;
  } | null;
  return new ProductsApiError(
    data?.error?.trim() || "Database unavailable. Product was not saved.",
    data?.code || "persistence_error",
  );
}

export async function fetchProducts(): Promise<ReviewProduct[]> {
  const response = await fetch("/api/products");
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as { products?: ReviewProduct[] };
  if (!data || !Array.isArray(data.products)) {
    throw new ProductsApiError("Malformed products response", "malformed_response");
  }
  return data.products;
}

export async function patchProduct(
  id: string,
  patch: ProductPatchPayload,
): Promise<ReviewProduct> {
  const response = await fetch(`/api/products/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as { product?: ReviewProduct };
  if (!data?.product) {
    throw new ProductsApiError("Malformed product response", "malformed_response");
  }
  return data.product;
}
