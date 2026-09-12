import type { SheinProduct } from "../types/Product.js";
import type {
  PersistedProduct,
  ProductPatch,
  SocialContentFields,
} from "./types.js";

export function emptyWorkflowFields(): Pick<
  PersistedProduct,
  | "approvalStatus"
  | "reviewStatus"
  | "published"
  | "postingStatus"
  | "socialContent"
  | "generatedContent"
  | "telegramPost"
  | "instagramPublished"
  | "instagramPostingStatus"
  | "instagramMediaId"
  | "instagramPublishedAt"
  | "instagramError"
> {
  return {
    approvalStatus: "pending",
    reviewStatus: "pending",
    published: false,
    postingStatus: "not_posted",
    socialContent: null,
    generatedContent: null,
    telegramPost: null,
    instagramPublished: false,
    instagramPostingStatus: "idle",
    instagramMediaId: null,
    instagramPublishedAt: null,
    instagramError: null,
  };
}

export function sheinToPersisted(
  product: SheinProduct,
  extras?: Partial<PersistedProduct>,
): PersistedProduct {
  return {
    ...product,
    ...emptyWorkflowFields(),
    ...extras,
    sellingPrice: extras?.sellingPrice ?? product.sellingPrice ?? null,
  };
}

/**
 * Merge SHEIN source fields onto an existing record without wiping user state.
 */
export function mergeImportOntoExisting(
  existing: PersistedProduct,
  incoming: SheinProduct,
): PersistedProduct {
  return {
    ...existing,
    sku: incoming.sku,
    name: incoming.name,
    originalPrice: incoming.originalPrice,
    salePrice: incoming.salePrice,
    currency: incoming.currency,
    attributes: incoming.attributes,
    primaryImage: incoming.primaryImage,
    images: incoming.images,
    stock: incoming.stock,
    variants: incoming.variants,
    sizes: incoming.sizes,
    colors: incoming.colors,
    source: "shein",
    // Preserve AI / user / publish / content fields from existing
    aiCategory: existing.aiCategory,
    aiConfidence: existing.aiConfidence,
    aiReason: existing.aiReason,
    finalCategory: existing.finalCategory,
    category: existing.finalCategory ?? existing.category,
    landedCost: existing.landedCost,
    calculatedPrice: existing.calculatedPrice,
    sellingPrice: existing.sellingPrice ?? null,
    approvalStatus: existing.approvalStatus,
    reviewStatus: existing.approvalStatus,
    published: existing.published,
    postingStatus: existing.postingStatus,
    socialContent: existing.socialContent,
    generatedContent: existing.generatedContent,
    telegramPost: existing.telegramPost,
    instagramPublished: existing.instagramPublished,
    instagramPostingStatus: existing.instagramPostingStatus,
    instagramMediaId: existing.instagramMediaId,
    instagramPublishedAt: existing.instagramPublishedAt,
    instagramError: existing.instagramError,
    updatedAt: new Date().toISOString(),
  };
}

export function applyProductPatch(
  current: PersistedProduct,
  patch: ProductPatch,
): PersistedProduct {
  const next: PersistedProduct = { ...current };

  if (patch.approvalStatus !== undefined) {
    next.approvalStatus = patch.approvalStatus;
    next.reviewStatus = patch.approvalStatus;
  }
  if (patch.finalCategory !== undefined) {
    next.finalCategory = patch.finalCategory;
    next.category = patch.finalCategory;
  }
  if (patch.category !== undefined && patch.finalCategory === undefined) {
    next.category = patch.category;
    next.finalCategory = patch.category;
  }
  if (patch.aiCategory !== undefined) {
    next.aiCategory = patch.aiCategory;
  }
  if (patch.aiConfidence !== undefined) {
    next.aiConfidence = patch.aiConfidence;
  }
  if (patch.aiReason !== undefined) {
    next.aiReason = patch.aiReason;
  }
  if (patch.landedCost !== undefined) {
    next.landedCost = patch.landedCost;
    next.calculatedPrice = patch.landedCost;
  }
  if (patch.calculatedPrice !== undefined && patch.landedCost === undefined) {
    next.calculatedPrice = patch.calculatedPrice;
    next.landedCost = patch.calculatedPrice;
  }
  if (patch.sellingPrice !== undefined) {
    next.sellingPrice = patch.sellingPrice;
  }
  if (patch.published !== undefined) {
    next.published = patch.published;
  }
  if (patch.postingStatus !== undefined) {
    next.postingStatus = patch.postingStatus;
  }
  if (patch.socialContent !== undefined) {
    next.socialContent = patch.socialContent;
  }
  if (patch.generatedContent !== undefined) {
    next.generatedContent = patch.generatedContent;
  }
  if (patch.telegramPost !== undefined) {
    next.telegramPost = patch.telegramPost;
  }
  if (patch.instagramPublished !== undefined) {
    next.instagramPublished = patch.instagramPublished;
  }
  if (patch.instagramPostingStatus !== undefined) {
    next.instagramPostingStatus = patch.instagramPostingStatus;
  }
  if (patch.instagramMediaId !== undefined) {
    next.instagramMediaId = patch.instagramMediaId;
  }
  if (patch.instagramPublishedAt !== undefined) {
    next.instagramPublishedAt = patch.instagramPublishedAt;
  }
  if (patch.instagramError !== undefined) {
    next.instagramError = patch.instagramError;
  }

  next.updatedAt = new Date().toISOString();
  return next;
}

export function resolveDisplayContent(
  generated: SocialContentFields | null,
  edited: SocialContentFields | null,
): SocialContentFields | null {
  if (edited) {
    return edited;
  }
  return generated;
}

export function cloneProduct(product: PersistedProduct): PersistedProduct {
  return {
    ...product,
    attributes: [...product.attributes],
    images: [...product.images],
    sizes: [...product.sizes],
    colors: [...product.colors],
    variants: product.variants.map((v) => ({
      ...v,
      attributes: [...v.attributes],
    })),
    socialContent: product.socialContent
      ? { ...product.socialContent }
      : null,
    generatedContent: product.generatedContent
      ? { ...product.generatedContent }
      : null,
    telegramPost: product.telegramPost
      ? {
          ...product.telegramPost,
          messageIds: product.telegramPost.messageIds
            ? [...product.telegramPost.messageIds]
            : undefined,
        }
      : null,
  };
}
