import type { ImageCandidate, ImageCandidateType } from "./types.js";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  return null;
}

function pushCandidate(
  out: ImageCandidate[],
  url: string | null,
  type: ImageCandidateType,
  sourceField: string,
): void {
  if (!url) {
    return;
  }
  const absolute = url.startsWith("//") ? `https:${url}` : url;
  out.push({
    url: absolute,
    type,
    width: null,
    height: null,
    order: out.length + 1,
    sourceField,
  });
}

/**
 * Extract image candidates from one cart-share product row.
 * Observed fields: goods_img, goodsImgInfo.originUrl, goodsImgInfo.url.
 * Does not invent gallery images.
 */
export function extractCartShareImageCandidates(
  rawProduct: unknown,
): ImageCandidate[] {
  if (!isPlainObject(rawProduct)) {
    return [];
  }

  const candidates: ImageCandidate[] = [];
  pushCandidate(
    candidates,
    asString(rawProduct.goods_img) ?? asString(rawProduct.goodsImg),
    "primary",
    "goods_img",
  );

  if (isPlainObject(rawProduct.goodsImgInfo)) {
    pushCandidate(
      candidates,
      asString(rawProduct.goodsImgInfo.originUrl),
      "origin",
      "goodsImgInfo.originUrl",
    );
    pushCandidate(
      candidates,
      asString(rawProduct.goodsImgInfo.url),
      "processed",
      "goodsImgInfo.url",
    );
  }

  return candidates;
}

/**
 * Map observed get_goods_detail_image.info.goods_images entries into candidates.
 */
export function extractGalleryImageCandidates(
  goodsImages: unknown,
  startingOrder = 1,
): ImageCandidate[] {
  if (!Array.isArray(goodsImages)) {
    return [];
  }

  const candidates: ImageCandidate[] = [];
  goodsImages.forEach((entry, index) => {
    if (typeof entry === "string") {
      pushCandidate(candidates, entry, "gallery", `goods_images[${index}]`);
      return;
    }
    if (!isPlainObject(entry)) {
      return;
    }
    const url =
      asString(entry.origin_image) ??
      asString(entry.originImage) ??
      asString(entry.image_url) ??
      asString(entry.imageUrl) ??
      asString(entry.url) ??
      asString(entry.goods_img) ??
      asString(entry.src);
    pushCandidate(
      candidates,
      url,
      "gallery",
      `goods_images[${index}]`,
    );
    if (candidates.length > 0) {
      candidates[candidates.length - 1]!.order = startingOrder + index;
    }
  });
  return candidates;
}
