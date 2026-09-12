import type { ImageCandidate } from "./types.js";

export type SelectProductImagesOptions = {
  maxImages?: number;
  /** Minimum byte size when known; candidates without size are kept. */
  minBytes?: number;
  /** Minimum width when known; candidates without width are kept. */
  minWidth?: number;
};

function normalizeUrl(url: string): string {
  let value = url.trim();
  if (value.startsWith("//")) {
    value = `https:${value}`;
  }
  // Drop query/hash — SHEIN CDN images are path-addressable.
  try {
    const parsed = new URL(value);
    parsed.hash = "";
    parsed.search = "";
    value = parsed.toString();
  } catch {
    // keep raw
  }
  return value;
}

/**
 * Normalize CDN variants of the same asset to a stable key for dedupe.
 * Based on observed ltwebstatic URL suffixes (_thumbnail_*, _square, _cropg_*).
 */
export function imageDedupeKey(url: string): string {
  const normalized = normalizeUrl(url);
  return normalized
    .replace(/_thumbnail_\d+x\d+/gi, "")
    .replace(/_thumbnail_\d+x/gi, "")
    .replace(/_square/gi, "")
    .replace(/_cropg_[a-z0-9]+/gi, "")
    .replace(/\.avif$/i, ".jpg")
    .toLowerCase();
}

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url) || /\/video\//i.test(url);
}

function isObviousUiAsset(url: string): boolean {
  return (
    /\/images3_ccc\//i.test(url) ||
    /\/ccc\//i.test(url) ||
    /badge|icon|sprite|logo/i.test(url)
  );
}

function isTinyThumbnail(candidate: ImageCandidate): boolean {
  if (/_thumbnail_\d+x/i.test(candidate.url)) {
    const match = candidate.url.match(/_thumbnail_(\d+)x/i);
    if (match) {
      const w = Number.parseInt(match[1] ?? "0", 10);
      if (w > 0 && w < 300) {
        return true;
      }
    }
  }
  if (candidate.width && candidate.width < 200) {
    return true;
  }
  if (candidate.type === "thumbnail") {
    return true;
  }
  return false;
}

function preferHigherResUrl(url: string): string {
  const normalized = normalizeUrl(url);
  // Prefer non-thumbnail / non-crop processed variants when selecting.
  return normalized
    .replace(/_thumbnail_\d+x\d+/gi, "")
    .replace(/_thumbnail_\d+x/gi, "");
}

function rankScore(candidate: ImageCandidate): number {
  let score = 0;
  // Preserve original SHEIN order as the primary signal.
  score += Math.max(0, 1000 - candidate.order * 10);

  if (candidate.type === "gallery") score += 50;
  if (candidate.type === "primary") score += 40;
  if (candidate.type === "origin") score += 35;
  if (candidate.type === "processed") score += 10;
  if (candidate.type === "thumbnail") score -= 80;

  if (/_thumbnail_/i.test(candidate.url)) score -= 40;
  if (/_cropg_/i.test(candidate.url)) score -= 5;
  if (/_square/i.test(candidate.url)) score -= 2;

  if (candidate.width && candidate.width >= 600) score += 15;
  if (candidate.height && candidate.height >= 600) score += 10;

  return score;
}

/**
 * Deterministic image selection independent of Playwright/Express/frontend.
 * Prefers SHEIN ordering, removes duplicates/UI assets/videos/tiny thumbs,
 * and returns at most `maxImages` (default 4). Never pads to force 4.
 */
export function selectProductImages(
  images: ImageCandidate[],
  options: SelectProductImagesOptions = {},
): string[] {
  const maxImages = options.maxImages ?? 4;
  const minBytes = options.minBytes ?? 0;
  const minWidth = options.minWidth ?? 0;

  const filtered = images
    .map((candidate, index) => ({
      ...candidate,
      url: preferHigherResUrl(candidate.url),
      order: candidate.order || index + 1,
    }))
    .filter((candidate) => Boolean(candidate.url))
    .filter((candidate) => !isVideoUrl(candidate.url))
    .filter((candidate) => !isObviousUiAsset(candidate.url))
    .filter((candidate) => !isTinyThumbnail(candidate))
    .filter((candidate) => {
      if (candidate.width && minWidth > 0 && candidate.width < minWidth) {
        return false;
      }
      return true;
    });

  // Dedupe by normalized asset key, keep best-ranked occurrence.
  const byKey = new Map<string, ImageCandidate & { score: number }>();
  for (const candidate of filtered) {
    const key = imageDedupeKey(candidate.url);
    const scored = { ...candidate, score: rankScore(candidate) };
    const existing = byKey.get(key);
    if (!existing || scored.score > existing.score) {
      byKey.set(key, scored);
    }
  }

  const ranked = [...byKey.values()].sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.order - b.order;
  });

  return ranked.slice(0, maxImages).map((candidate) => candidate.url);
}
