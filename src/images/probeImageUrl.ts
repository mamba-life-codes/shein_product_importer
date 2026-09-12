import type { ImageUrlProbeResult } from "./types.js";

/**
 * Probe whether a CDN image URL is publicly retrievable.
 * No cookies/auth are attached.
 */
export async function probeImageUrl(url: string): Promise<ImageUrlProbeResult> {
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: {
        // Normal browser-like accept only — not fingerprint spoofing.
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get("content-type");
    return {
      url,
      status: response.status,
      contentType,
      sizeBytes: buffer.byteLength,
      finalUrl: response.url,
      redirected: response.redirected || response.url !== url,
      ok: response.ok && Boolean(contentType && contentType.startsWith("image/")),
    };
  } catch (error) {
    return {
      url,
      status: null,
      contentType: null,
      sizeBytes: null,
      finalUrl: null,
      redirected: false,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
