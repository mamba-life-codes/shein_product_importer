import { normalizeImageUrl } from "./normalizeImageUrl.js";

export type DownloadedImage = {
  buffer: Buffer;
  contentType: string;
  sourceUrl: string;
};

/**
 * Download a product image server-side. No CAPTCHA bypass — plain HTTP(S) GET.
 */
export async function downloadProductImage(
  sourceUrl: string,
  options?: { timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<DownloadedImage> {
  const normalized = normalizeImageUrl(sourceUrl);
  if (!normalized) {
    throw new Error("Invalid image URL");
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 20_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(normalized, {
      method: "GET",
      signal: controller.signal,
      headers: {
        Accept: "image/*,*/*",
        "User-Agent": "shein-product-importer/0.15",
      },
      redirect: "follow",
    });
    if (!response.ok) {
      throw new Error(`Unable to download product image (${response.status})`);
    }
    const contentType =
      response.headers.get("content-type")?.split(";")[0]?.trim() ||
      "image/jpeg";
    if (!contentType.startsWith("image/")) {
      throw new Error("Downloaded file is not an image");
    }
    const ab = await response.arrayBuffer();
    const buffer = Buffer.from(ab);
    if (buffer.length === 0) {
      throw new Error("Unable to download product image");
    }
    return { buffer, contentType, sourceUrl: normalized };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Unable to download product image (timeout)");
    }
    if (error instanceof Error) {
      throw error;
    }
    throw new Error("Unable to download product image");
  } finally {
    clearTimeout(timer);
  }
}
