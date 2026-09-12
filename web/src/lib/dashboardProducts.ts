import type { ReviewProduct } from "../types/product";

export type DashboardStatusFilter =
  | "all"
  | "approved"
  | "published"
  | "unpublished";

export type TikTokProductPublishState = {
  status: "none" | "draft" | "ready" | "exported" | "posted" | "archived";
  contentId?: string;
  label: string;
};

export type PlatformConnectionStatus = {
  telegram: { configured: boolean; status: string };
  instagram: { configured: boolean; status: string };
  tiktok: { configured: boolean; status: string; note?: string };
};

export function isProductPublished(product: ReviewProduct): boolean {
  return Boolean(product.published) || product.postingStatus === "posted";
}

export function getApprovedProducts(
  products: ReviewProduct[],
): ReviewProduct[] {
  return products.filter((product) => product.approvalStatus === "approved");
}

export function getDashboardSummary(products: ReviewProduct[]) {
  const approved = getApprovedProducts(products);
  let published = 0;
  for (const product of approved) {
    if (isProductPublished(product)) {
      published += 1;
    }
  }
  return {
    approved: approved.length,
    unpublished: approved.length - published,
    published,
    total: approved.length,
  };
}

export function filterDashboardProducts(
  products: ReviewProduct[],
  options: {
    status: DashboardStatusFilter;
    categoryId: string | "all";
    search: string;
  },
): ReviewProduct[] {
  const query = options.search.trim().toLowerCase();

  return getApprovedProducts(products).filter((product) => {
    if (options.status === "published" && !isProductPublished(product)) {
      return false;
    }
    if (options.status === "unpublished" && isProductPublished(product)) {
      return false;
    }

    if (
      options.categoryId !== "all" &&
      product.finalCategory !== options.categoryId
    ) {
      return false;
    }

    if (query) {
      const name = product.name.toLowerCase();
      const sku = (product.sku ?? "").toLowerCase();
      if (!name.includes(query) && !sku.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

export function canPublishProduct(product: ReviewProduct): boolean {
  const hasImage = Boolean(
    product.primaryImage ||
      (Array.isArray(product.images) && product.images.length > 0),
  );
  return (
    product.approvalStatus === "approved" &&
    !isProductPublished(product) &&
    product.postingStatus !== "posting" &&
    Boolean(product.socialContent?.caption?.trim()) &&
    hasImage
  );
}

export function isInstagramPublished(product: ReviewProduct): boolean {
  return (
    Boolean(product.instagramPublished) ||
    product.instagramPostingStatus === "published"
  );
}

export function canPublishInstagram(product: ReviewProduct): boolean {
  const hasImage = Boolean(
    product.primaryImage ||
      (Array.isArray(product.images) && product.images.length > 0),
  );
  return (
    product.approvalStatus === "approved" &&
    !isInstagramPublished(product) &&
    product.instagramPostingStatus !== "posting" &&
    Boolean(product.socialContent?.caption?.trim()) &&
    hasImage
  );
}

/** Shared marketing description reused across platforms (no extra AI). */
export function getMarketingDescription(product: ReviewProduct): string | null {
  const body = product.socialContent?.body?.trim() || "";
  return body || null;
}

export function telegramStatusLabel(product: ReviewProduct): string {
  if (isProductPublished(product)) return "Published";
  if (product.postingStatus === "posting") return "Publishing…";
  if (product.postingStatus === "failed") return "Failed";
  return "Unpublished";
}

export function instagramStatusLabel(
  product: ReviewProduct,
  connected: boolean,
): string {
  if (!connected) return "Not connected";
  if (isInstagramPublished(product)) return "Published";
  if (product.instagramPostingStatus === "posting") return "Publishing…";
  if (product.instagramPostingStatus === "failed") return "Failed";
  return "Unpublished";
}

export function resolveTikTokStateForProduct(
  productId: string,
  contents: Array<{
    id: string;
    status: string;
    productIds: string[];
  }>,
): TikTokProductPublishState {
  const matches = contents.filter((c) => c.productIds.includes(productId));
  if (matches.length === 0) {
    return { status: "none", label: "No content" };
  }
  const preferred =
    matches.find((c) => c.status === "posted") ??
    matches.find((c) => c.status === "exported") ??
    matches.find((c) => c.status === "ready") ??
    matches.find((c) => c.status === "draft") ??
    matches[0]!;
  const status = preferred.status as TikTokProductPublishState["status"];
  const labels: Record<string, string> = {
    draft: "Draft",
    ready: "Content Ready",
    exported: "Exported",
    posted: "Posted",
    archived: "Archived",
  };
  return {
    status: status in labels ? status : "draft",
    contentId: preferred.id,
    label: labels[preferred.status] ?? "Content exists",
  };
}

/** Keep selection limited to currently visible product ids. */
export function pruneSelection(
  selectedIds: string[],
  visibleIds: string[],
): string[] {
  const visible = new Set(visibleIds);
  return selectedIds.filter((id) => visible.has(id));
}
