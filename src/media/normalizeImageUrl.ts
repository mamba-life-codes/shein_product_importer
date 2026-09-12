/** Normalize protocol-relative and validate http(s) image URLs. */
export function normalizeImageUrl(value: string): string | null {
  let next = value.trim();
  if (!next) {
    return null;
  }
  if (next.startsWith("//")) {
    next = `https:${next}`;
  }
  try {
    const url = new URL(next);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}
