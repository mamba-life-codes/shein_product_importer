import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AIContentGenerator } from "../src/ai/AIContentGenerator.js";
import { CONTENT_GENERATION_PROMPT } from "../src/ai/contentPrompt.js";
import {
  contentGenerationResultSchema,
  generateContentInputSchema,
  marketingDescriptionSchema,
  type ContentGenerationResult,
  type GenerateContentInput,
} from "../src/ai/contentSchema.js";
import { assembleSocialContentResult } from "../src/social/index.js";
import { DEFAULT_SOCIAL_CONTENT_SETTINGS } from "../src/settings/defaults.js";

function sampleInput(
  overrides: Partial<GenerateContentInput> = {},
): GenerateContentInput {
  return {
    id: "1",
    name: "Women's Elegant Bodycon Dress",
    category: "Dress",
    attributes: ["Blue", "S"],
    sizes: ["S", "M", "L"],
    colors: ["Blue", "Red"],
    primaryImage: "https://example.com/dress.jpg",
    images: ["https://example.com/dress.jpg"],
    ...overrides,
  };
}

class MockContentGenerator implements AIContentGenerator {
  constructor(
    private readonly impl: (
      product: GenerateContentInput,
    ) => Promise<ContentGenerationResult>,
  ) {}

  generateContent(
    product: GenerateContentInput,
  ): Promise<ContentGenerationResult> {
    return this.impl(product);
  }
}

describe("contentGenerationResultSchema", () => {
  it("accepts valid assembled content", () => {
    const parsed = contentGenerationResultSchema.safeParse({
      title: "Elegant Bodycon Dress",
      body: "Elegant look ✨",
      caption: "Type: 👗💥\n\nElegant look ✨",
    });
    assert.equal(parsed.success, true);
  });

  it("rejects invalid AI response", () => {
    assert.equal(contentGenerationResultSchema.safeParse({}).success, false);
  });
});

describe("marketingDescriptionSchema", () => {
  it("accepts description-only AI output", () => {
    assert.equal(
      marketingDescriptionSchema.safeParse({
        description: "Elegant and chic ✨",
      }).success,
      true,
    );
  });
});

describe("generateContentInputSchema", () => {
  it("accepts a valid product without prices", () => {
    const parsed = generateContentInputSchema.safeParse(sampleInput());
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal("calculatedPrice" in parsed.data, false);
      assert.equal("landedCost" in parsed.data, false);
    }
  });

  it("rejects missing product name", () => {
    const parsed = generateContentInputSchema.safeParse(
      sampleInput({ name: "" }),
    );
    assert.equal(parsed.success, false);
  });

  it("strips unknown price fields from input objects via schema shape", () => {
    const parsed = generateContentInputSchema.safeParse({
      ...sampleInput(),
      calculatedPrice: 4150,
      landedCost: 4150,
      currency: "ETB",
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(
        Object.prototype.hasOwnProperty.call(parsed.data, "calculatedPrice"),
        false,
      );
      assert.equal(
        Object.prototype.hasOwnProperty.call(parsed.data, "landedCost"),
        false,
      );
    }
  });

  it("allows empty sizes and colors", () => {
    const parsed = generateContentInputSchema.safeParse(
      sampleInput({ sizes: [], colors: [] }),
    );
    assert.equal(parsed.success, true);
  });
});

describe("MockContentGenerator (no real Gemini calls)", () => {
  it("returns assembled content without prices", async () => {
    const generator = new MockContentGenerator(async (product) =>
      assembleSocialContentResult({
        product: {
          name: product.name,
          category: product.category,
          sizes: product.sizes,
          colors: product.colors,
        },
        description: "A stylish and elegant piece ✨",
        settings: DEFAULT_SOCIAL_CONTENT_SETTINGS,
      }),
    );

    const result = await generator.generateContent(sampleInput());
    assert.equal(result.title.length > 0, true);
    assert.match(result.caption, /S, M, L/);
    assert.match(result.caption, /Blue, Red/);
    assert.match(result.caption, /@jeremyorder/);
    assert.equal(result.caption.includes("4150"), false);
    assert.equal(result.caption.includes("ETB"), false);
    assert.equal(result.caption.includes("Price"), false);
    assert.equal(result.caption.includes("Landed"), false);
  });

  it("content never contains landed cost or source price fields from input", async () => {
    const generator = new MockContentGenerator(async (product) => {
      const blob = JSON.stringify(product);
      assert.equal(blob.includes("landedCost"), false);
      assert.equal(blob.includes("calculatedPrice"), false);
      assert.equal(blob.includes("salePrice"), false);
      return assembleSocialContentResult({
        product: {
          name: product.name,
          category: product.category,
          sizes: product.sizes,
          colors: product.colors,
        },
        description: "Appeal line ✨",
        settings: DEFAULT_SOCIAL_CONTENT_SETTINGS,
      });
    });

    const result = await generator.generateContent(sampleInput());
    assert.equal(result.caption.includes("Appeal line"), true);
  });
});

describe("CONTENT_GENERATION_PROMPT rules", () => {
  it("forbids prices and contact invention", () => {
    assert.match(CONTENT_GENERATION_PROMPT, /Do NOT include any price/i);
    assert.match(CONTENT_GENERATION_PROMPT, /phone numbers/i);
    assert.match(CONTENT_GENERATION_PROMPT, /Telegram usernames/i);
  });
});
