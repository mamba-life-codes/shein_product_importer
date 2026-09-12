import { describe, expect, it } from "vitest";
import {
  canPublishInstagram,
  canPublishProduct,
  filterDashboardProducts,
  getApprovedProducts,
  getDashboardSummary,
  isInstagramPublished,
  isProductPublished,
  pruneSelection,
  resolveTikTokStateForProduct,
} from "../lib/dashboardProducts";
import type { ReviewProduct } from "../types/product";
import { makeProduct } from "../test/fixtures";

function review(
  overrides: Partial<ReviewProduct> & { id: string },
): ReviewProduct {
  return {
    ...makeProduct(overrides),
    approvalStatus: overrides.approvalStatus ?? "approved",
    reviewStatus: overrides.reviewStatus ?? overrides.approvalStatus ?? "approved",
    published: overrides.published ?? false,
    postingStatus: overrides.postingStatus ?? "not_posted",
    socialContent:
      overrides.socialContent === undefined
        ? {
            title: "Title",
            body: "Body",
            caption: "Caption text",
          }
        : overrides.socialContent,
    ...overrides,
  };
}

describe("dashboardProducts helpers", () => {
  const catalog = [
    review({
      id: "1",
      name: "Summer Dress",
      sku: "SKU-DRESS",
      finalCategory: "dress",
      approvalStatus: "approved",
    }),
    review({
      id: "2",
      name: "Crop Top",
      sku: "SKU-CROP",
      finalCategory: "crop",
      approvalStatus: "approved",
      published: true,
      postingStatus: "posted",
    }),
    review({
      id: "3",
      name: "Rejected Bag",
      sku: "SKU-BAG",
      finalCategory: "bag",
      approvalStatus: "rejected",
    }),
    review({
      id: "4",
      name: "Pending Jeans",
      sku: "SKU-JEANS",
      finalCategory: "jeans",
      approvalStatus: "pending",
    }),
  ];

  it("excludes rejected/pending from approved pool", () => {
    expect(getApprovedProducts(catalog).map((p) => p.id)).toEqual(["1", "2"]);
  });

  it("detects published products", () => {
    expect(isProductPublished(catalog[1])).toBe(true);
    expect(isProductPublished(catalog[0])).toBe(false);
  });

  it("filters by published / unpublished", () => {
    expect(
      filterDashboardProducts(catalog, {
        status: "published",
        categoryId: "all",
        search: "",
      }).map((p) => p.id),
    ).toEqual(["2"]);
    expect(
      filterDashboardProducts(catalog, {
        status: "unpublished",
        categoryId: "all",
        search: "",
      }).map((p) => p.id),
    ).toEqual(["1"]);
  });

  it("filters by category and search together", () => {
    expect(
      filterDashboardProducts(catalog, {
        status: "all",
        categoryId: "dress",
        search: "summer",
      }).map((p) => p.id),
    ).toEqual(["1"]);
    expect(
      filterDashboardProducts(catalog, {
        status: "all",
        categoryId: "dress",
        search: "crop",
      }),
    ).toEqual([]);
    expect(
      filterDashboardProducts(catalog, {
        status: "all",
        categoryId: "all",
        search: "sku-crop",
      }).map((p) => p.id),
    ).toEqual(["2"]);
  });

  it("summary counts ignore rejected products", () => {
    expect(getDashboardSummary(catalog)).toEqual({
      approved: 2,
      unpublished: 1,
      published: 1,
      total: 2,
    });
  });

  it("pruneSelection keeps only visible ids", () => {
    expect(pruneSelection(["1", "2", "9"], ["1", "3"])).toEqual(["1"]);
  });

  it("canPublishProduct requires approval, content, image, unpublished", () => {
    expect(canPublishProduct(catalog[0])).toBe(true);
    expect(canPublishProduct(catalog[1])).toBe(false);
    expect(
      canPublishProduct(
        review({
          id: "x",
          socialContent: null,
        }),
      ),
    ).toBe(false);
    expect(
      canPublishProduct(
        review({
          id: "y",
          primaryImage: null,
          images: [],
        }),
      ),
    ).toBe(false);
  });

  it("Instagram publish helpers are independent from Telegram published state", () => {
    const telegramPublished = review({
      id: "tg",
      published: true,
      postingStatus: "posted",
      instagramPublished: false,
      instagramPostingStatus: "idle",
    });
    expect(isProductPublished(telegramPublished)).toBe(true);
    expect(isInstagramPublished(telegramPublished)).toBe(false);
    expect(canPublishInstagram(telegramPublished)).toBe(true);
    expect(canPublishProduct(telegramPublished)).toBe(false);

    const igPublished = review({
      id: "ig",
      published: false,
      postingStatus: "not_posted",
      instagramPublished: true,
      instagramPostingStatus: "published",
    });
    expect(canPublishInstagram(igPublished)).toBe(false);
    expect(canPublishProduct(igPublished)).toBe(true);
  });

  it("resolves TikTok dashboard state from existing content records", () => {
    expect(resolveTikTokStateForProduct("1", []).label).toBe("No content");
    expect(
      resolveTikTokStateForProduct("1", [
        { id: "c1", status: "ready", productIds: ["1", "2"] },
      ]),
    ).toMatchObject({ status: "ready", label: "Content Ready", contentId: "c1" });
  });
});
