import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { applyProductPricing } from "../src/pricing/applyProductPricing.js";
import {
  calculateLandedCost,
  calculatePrice,
} from "../src/pricing/calculatePrice.js";
import { CATEGORY_FEES } from "../src/pricing/categories.js";
import {
  DEFAULT_CATEGORIES,
  resetCategorySettingsService,
  resetPricingSettingsService,
} from "../src/settings/index.js";
import type { SheinProduct } from "../src/types/Product.js";

function sampleProduct(salePrice: number | null): SheinProduct {
  return {
    id: "1",
    sku: "SKU",
    name: "Sample",
    originalPrice: 30,
    salePrice,
    currency: null,
    attributes: ["Blue", "S"],
    primaryImage: null,
    images: [],
    stock: true,
    category: null,
    aiCategory: null,
    aiConfidence: null,
    aiReason: null,
    finalCategory: null,
    landedCost: null,
    calculatedPrice: null,
    sellingPrice: null,
    source: "shein",
    variants: [
      {
        sku: "SKU",
        attributes: ["Blue", "S"],
        originalPrice: 30,
        salePrice,
        currency: null,
        stock: true,
      },
    ],
    sizes: ["S"],
    colors: ["Blue"],
  };
}

beforeEach(() => {
  resetCategorySettingsService(DEFAULT_CATEGORIES);
  resetPricingSettingsService({ shipmentMultiplier: 130 });
});

describe("calculateLandedCost / calculatePrice", () => {
  it("calculates Dress: 25 × 130 + 900 = 4150", () => {
    assert.equal(calculateLandedCost(25, "dress"), 4150);
    assert.equal(calculatePrice(25, "Dress"), 4150);
  });

  it("calculates Crop: 25 × 130 + 700 = 3950", () => {
    assert.equal(calculateLandedCost(25, "crop"), 3950);
    assert.equal(calculatePrice(25, "Crop"), 3950);
  });

  it("calculates Bag: 25 × 130 + 700 = 3950", () => {
    assert.equal(calculateLandedCost(25, "bag"), 3950);
    assert.equal(calculatePrice(25, "Bag"), 3950);
  });

  it("calculates Others: 25 × 130 + 400 = 3650", () => {
    assert.equal(calculateLandedCost(25, "others"), 3650);
    assert.equal(calculatePrice(25, "Others"), 3650);
  });

  it("new categories with fee 0: 25 × 130 + 0 = 3250", () => {
    assert.equal(calculateLandedCost(25, "jeans"), 3250);
    assert.equal(calculateLandedCost(25, "jacket"), 3250);
  });

  it("uses configurable shipmentMultiplier", () => {
    resetPricingSettingsService({ shipmentMultiplier: 100 });
    assert.equal(calculateLandedCost(25, "dress"), 25 * 100 + 900);
  });

  it("handles decimal source prices deterministically", () => {
    assert.equal(calculateLandedCost(12.99, "dress"), 2588.7);
    assert.equal(calculatePrice("12.99", "Crop"), 1688.7 + CATEGORY_FEES.Crop);
  });

  it("allows zero source price (fee only)", () => {
    assert.equal(calculatePrice(0, "Others"), 400);
    assert.equal(calculatePrice("0", "Dress"), 900);
  });

  it("rejects invalid prices", () => {
    assert.equal(calculatePrice(undefined, "Dress"), null);
    assert.equal(calculatePrice(null, "Dress"), null);
    assert.equal(calculatePrice(Number.NaN, "Dress"), null);
    assert.equal(calculatePrice(Number.POSITIVE_INFINITY, "Dress"), null);
    assert.equal(calculatePrice("not-a-number", "Dress"), null);
    assert.equal(calculatePrice("", "Dress"), null);
    assert.equal(calculatePrice(-1, "Dress"), null);
  });

  it("rejects unknown category", () => {
    assert.equal(calculatePrice(25, "Complete"), null);
    assert.equal(calculatePrice(25, "NotACategory"), null);
    assert.equal(calculatePrice(25, null), null);
  });
});

describe("applyProductPricing", () => {
  it("sets finalCategory id, landedCost, and mirrors calculatedPrice", () => {
    const priced = applyProductPricing(sampleProduct(25), "Dress");
    assert.equal(priced.finalCategory, "dress");
    assert.equal(priced.category, "dress");
    assert.equal(priced.landedCost, 4150);
    assert.equal(priced.calculatedPrice, 4150);
    assert.equal(priced.sellingPrice, null);
    assert.equal(priced.aiCategory, null);
  });

  it("recalculates landed cost when category overridden", () => {
    let product = applyProductPricing(sampleProduct(25), "dress");
    assert.equal(product.landedCost, 4150);
    product = applyProductPricing(product, "crop");
    assert.equal(product.finalCategory, "crop");
    assert.equal(product.landedCost, 3950);
  });
});
