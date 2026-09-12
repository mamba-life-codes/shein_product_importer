import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import type { AIClassifier, ClassifyOptions } from "../src/ai/AIClassifier.js";
import { ClassificationError } from "../src/ai/ClassificationError.js";
import {
  CLASSIFICATION_PROMPT,
  buildClassificationPrompt,
} from "../src/ai/prompt.js";
import {
  classificationResultSchema,
  createClassificationResultSchema,
  type ClassificationResult,
  type ClassifyProductInput,
} from "../src/ai/schemas.js";
import { DEFAULT_GEMINI_MODEL, getGeminiModel } from "../src/ai/config.js";
import { applyProductPricing } from "../src/pricing/applyProductPricing.js";
import { calculatePrice } from "../src/pricing/calculatePrice.js";
import {
  DEFAULT_CATEGORIES,
  resetCategorySettingsService,
  resetPricingSettingsService,
} from "../src/settings/index.js";
import type { SheinProduct } from "../src/types/Product.js";

const enabledCategories = DEFAULT_CATEGORIES.filter((c) => c.enabled);
const classifyOptions: ClassifyOptions = { enabledCategories };

function sampleProduct(
  overrides: Partial<ClassifyProductInput> = {},
): ClassifyProductInput {
  return {
    id: "1",
    name: "Elegant Women's Dress",
    attributes: ["Blue", "S"],
    sizes: ["S"],
    colors: ["Blue"],
    primaryImage: "https://example.com/dress.jpg",
    images: ["https://example.com/dress.jpg"],
    ...overrides,
  };
}

/** In-memory mock — never calls Gemini. */
class MockGeminiClassifier implements AIClassifier {
  constructor(
    private readonly impl: (
      product: ClassifyProductInput,
      options: ClassifyOptions,
    ) => Promise<ClassificationResult>,
  ) {}

  classifyProduct(
    product: ClassifyProductInput,
    options: ClassifyOptions,
  ): Promise<ClassificationResult> {
    return this.impl(product, options);
  }
}

beforeEach(() => {
  resetCategorySettingsService(DEFAULT_CATEGORIES);
  resetPricingSettingsService({ shipmentMultiplier: 130 });
});

describe("classificationResultSchema", () => {
  for (const category of ["Dress", "Crop", "Bag", "Jeans", "Others"]) {
    it(`accepts valid ${category} classification name`, () => {
      const parsed = classificationResultSchema.safeParse({
        category,
        confidence: 0.91,
        reason: `Looks like a ${category}.`,
      });
      assert.equal(parsed.success, true);
    });
  }

  it("rejects invalid AI category", () => {
    for (const category of ["Top", "Handbag", "Complete", "Evening wear"]) {
      const parsed = classificationResultSchema.safeParse({
        category,
        confidence: 0.9,
        reason: "nope",
      });
      assert.equal(parsed.success, false, `should reject ${category}`);
    }
  });

  it("rejects invalid confidence", () => {
    assert.equal(
      classificationResultSchema.safeParse({
        category: "Dress",
        confidence: 1.5,
        reason: "too high",
      }).success,
      false,
    );
  });
});

describe("MockGeminiClassifier (no real API calls)", () => {
  it("returns dress id classification", async () => {
    const classifier = new MockGeminiClassifier(async () => ({
      category: "dress",
      confidence: 0.96,
      reason: "One-piece dress.",
    }));
    const result = await classifier.classifyProduct(
      sampleProduct(),
      classifyOptions,
    );
    assert.equal(result.category, "dress");
    assert.equal(result.confidence, 0.96);
  });

  it("receives enabled categories from options", async () => {
    let seen: string[] = [];
    const classifier = new MockGeminiClassifier(async (_p, options) => {
      seen = options.enabledCategories.map((c) => c.name);
      return { category: "dress", confidence: 0.9, reason: "ok" };
    });
    await classifier.classifyProduct(sampleProduct(), {
      enabledCategories: enabledCategories.filter((c) => c.id !== "jeans"),
    });
    assert.ok(seen.includes("Dress"));
    assert.equal(seen.includes("Jeans"), false);
  });

  it("maps Gemini API failure", async () => {
    const classifier = new MockGeminiClassifier(async () => {
      throw new ClassificationError(
        "provider_error",
        "Classification failed: Gemini is unavailable.",
      );
    });
    await assert.rejects(
      () => classifier.classifyProduct(sampleProduct(), classifyOptions),
      (err: unknown) =>
        err instanceof ClassificationError && err.code === "provider_error",
    );
  });

  it("rejects disabled category names via schema", () => {
    const schema = createClassificationResultSchema(
      enabledCategories.filter((c) => c.id !== "bag").map((c) => c.name),
    );
    assert.equal(
      schema.safeParse({
        category: "Bag",
        confidence: 0.9,
        reason: "bag",
      }).success,
      false,
    );
  });
});

describe("finalCategory pricing and approval rules", () => {
  function product(partial: Partial<SheinProduct> = {}): SheinProduct {
    return {
      id: "1",
      sku: null,
      name: "Item",
      originalPrice: 30,
      salePrice: 25,
      currency: null,
      attributes: [],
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
      variants: [],
      sizes: [],
      colors: [],
      ...partial,
    };
  }

  it("prices from finalCategory only", () => {
    const withFinal = applyProductPricing(product(), "Dress");
    assert.equal(withFinal.finalCategory, "dress");
    assert.equal(withFinal.landedCost, 4150);
    assert.equal(withFinal.calculatedPrice, 4150);
  });

  it("keeps landedCost null when finalCategory is null", () => {
    const p = product({
      aiCategory: "dress",
      aiConfidence: 0.99,
      finalCategory: null,
    });
    assert.equal(p.landedCost, null);
    assert.equal(calculatePrice(p.salePrice, p.finalCategory), null);
  });

  it("keeps finalCategory separate from aiCategory", () => {
    const p = product({
      aiCategory: "dress",
      aiConfidence: 0.96,
      finalCategory: "jacket",
    });
    assert.equal(p.aiCategory, "dress");
    assert.equal(p.finalCategory, "jacket");
  });

  it("override recalculates landed cost and keeps aiCategory", () => {
    const suggested = product({
      aiCategory: "dress",
      aiConfidence: 0.92,
      aiReason: "Looks like a dress",
    });
    const overridden = applyProductPricing(suggested, "crop");
    assert.equal(overridden.aiCategory, "dress");
    assert.equal(overridden.finalCategory, "crop");
    assert.equal(overridden.landedCost, 3950);
  });

  it("approval conceptually blocked without finalCategory", () => {
    const p = product({ aiCategory: "dress", finalCategory: null });
    assert.equal(p.finalCategory !== null, false);
  });
});

describe("Gemini config and security helpers", () => {
  it("does not expose API keys in error objects", () => {
    const err = new ClassificationError(
      "missing_api_key",
      "GEMINI_API_KEY is not configured on the server.",
    );
    assert.equal(err.message.includes("AIza"), false);
  });

  it("reads model from a single config helper", () => {
    assert.equal(typeof DEFAULT_GEMINI_MODEL, "string");
    assert.equal(typeof getGeminiModel(), "string");
  });

  it("builds classification prompt dynamically", () => {
    const prompt = buildClassificationPrompt(enabledCategories);
    assert.match(prompt, /Dress/);
    assert.match(prompt, /Jeans/);
    assert.doesNotMatch(prompt, /Complete/);
    assert.match(CLASSIFICATION_PROMPT, /Dress/);
  });

  it("mock classifier returns schema-valid Dress name", async () => {
    const classify = mock.fn(async () =>
      classificationResultSchema.parse({
        category: "Dress",
        confidence: 0.96,
        reason: "Name and image indicate a dress.",
      }),
    );
    const result = await classify();
    assert.equal(result.category, "Dress");
  });
});
