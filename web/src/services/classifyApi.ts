import type {
  ClassificationResponse,
  SheinProduct,
} from "../types/product";

export class ClassifyApiError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "ClassifyApiError";
    this.code = code;
  }
}

export async function classifyProduct(
  product: Pick<
    SheinProduct,
    "id" | "name" | "attributes" | "sizes" | "colors" | "primaryImage" | "images"
  >,
): Promise<ClassificationResponse> {
  const response = await fetch("/api/classify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      product: {
        id: product.id,
        name: product.name,
        attributes: product.attributes,
        sizes: product.sizes,
        colors: product.colors,
        primaryImage: product.primaryImage,
        images: product.images,
      },
    }),
  });

  const data = (await response.json().catch(() => null)) as
    | ClassificationResponse
    | { error?: string; code?: string }
    | null;

  if (!response.ok) {
    const code =
      data && "code" in data && typeof data.code === "string"
        ? data.code
        : "classify_failed";
    const message =
      data &&
      "error" in data &&
      typeof data.error === "string" &&
      data.error.trim()
        ? data.error
        : "Classification failed";
    throw new ClassifyApiError(message, code);
  }

  if (
    !data ||
    !("category" in data) ||
    !("confidence" in data) ||
    !("reason" in data)
  ) {
    throw new ClassifyApiError("Classification failed", "malformed_response");
  }

  return data;
}
