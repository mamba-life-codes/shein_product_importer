import type { ContentGenerationResult, ReviewProduct } from "../types/product";

export class GenerateContentApiError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "GenerateContentApiError";
    this.code = code;
  }
}

export async function generateSocialContent(
  product: ReviewProduct,
  categoryDisplayName?: string | null,
): Promise<ContentGenerationResult> {
  const response = await fetch("/api/generate-content", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      product: {
        id: String(product.id),
        name: product.name,
        category: categoryDisplayName ?? null,
        attributes: Array.isArray(product.attributes) ? product.attributes : [],
        sizes: Array.isArray(product.sizes) ? product.sizes : [],
        colors: Array.isArray(product.colors) ? product.colors : [],
        primaryImage: product.primaryImage ?? null,
        images: Array.isArray(product.images) ? product.images : [],
      },
    }),
  });

  const data = (await response.json().catch(() => null)) as
    | ContentGenerationResult
    | { error?: string; code?: string }
    | null;

  if (!response.ok) {
    throw new GenerateContentApiError(
      data && "error" in data && typeof data.error === "string" && data.error.trim()
        ? data.error
        : "Unable to generate content. Please try again.",
      data && "code" in data && typeof data.code === "string"
        ? data.code
        : "generate_failed",
    );
  }

  if (
    !data ||
    !("caption" in data) ||
    typeof data.caption !== "string" ||
    typeof data.title !== "string" ||
    typeof data.body !== "string"
  ) {
    throw new GenerateContentApiError(
      "Unable to generate content. Please try again.",
      "malformed_response",
    );
  }

  return {
    title: data.title,
    body: data.body,
    caption: data.caption,
  };
}
