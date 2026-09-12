import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OllamaTikTokConceptGenerator } from "../src/ai/OllamaTikTokConceptGenerator.js";
import { buildTikTokConceptPrompt } from "../src/ai/tiktokConceptPrompt.js";
import { parseAndValidateConcept } from "../src/ai/GeminiTikTokConceptGenerator.js";
import {
  buildCleanProductForAi,
  normalizeProductTitle,
} from "../src/products/ProductTitleNormalizer.js";
import { DEFAULT_TIKTOK_BRAND_SETTINGS } from "../src/settings/TikTokBrandSettingsService.js";
import { buildSlideHtml } from "../src/tiktok/index.js";
import { toTikTokProductRef } from "../src/tiktok/index.js";

describe("ProductTitleNormalizer", () => {
  it("removes RAFFERIZA while keeping fashion info", () => {
    const raw = "RAFFERIZA Women's Elegant Denim Mini Dress";
    const cleaned = normalizeProductTitle(raw);
    assert.doesNotMatch(cleaned, /RAFFERIZA/i);
    assert.match(cleaned, /Elegant/i);
    assert.match(cleaned, /Denim/i);
    assert.match(cleaned, /Mini/i);
    assert.match(cleaned, /Dress/i);
  });

  it("removes FIRERIE while keeping fashion info", () => {
    const cleaned = normalizeProductTitle("FIRERIE Women's Casual Pink Dress");
    assert.doesNotMatch(cleaned, /FIRERIE/i);
    assert.match(cleaned, /Casual/i);
    assert.match(cleaned, /Pink/i);
    assert.match(cleaned, /Dress/i);
  });

  it("does not strip titles that are already clean", () => {
    const raw = "Elegant Pink Denim Dress";
    assert.equal(normalizeProductTitle(raw), raw);
  });

  it("preserves Black Pink Denim Mini Elegant descriptors", () => {
    const cleaned = normalizeProductTitle(
      "RAFFERIZA Black Pink Denim Mini Elegant Dress",
    );
    for (const word of ["Black", "Pink", "Denim", "Mini", "Elegant"]) {
      assert.match(cleaned, new RegExp(word, "i"));
    }
    assert.doesNotMatch(cleaned, /RAFFERIZA/i);
  });

  it("handles Brand: / By / dash seller patterns", () => {
    assert.doesNotMatch(
      normalizeProductTitle("Brand: RAFFERIZA Women's Dress"),
      /RAFFERIZA/i,
    );
    assert.doesNotMatch(
      normalizeProductTitle("By FIRERIE Women's Dress"),
      /FIRERIE/i,
    );
    assert.doesNotMatch(
      normalizeProductTitle("RAFFERIZA - Women's Dress"),
      /RAFFERIZA/i,
    );
  });

  it("builds structured clean AI product without raw retailer title", () => {
    const clean = buildCleanProductForAi({
      id: "1",
      name: "RAFFERIZA Women's Elegant Denim Mini Dress Summer Casual",
      category: "Dress",
      sizes: ["S", "M", "L"],
      colors: ["Blue"],
      attributes: ["Long Sleeve"],
    });
    assert.equal(clean.category, "Dress");
    assert.deepEqual(clean.sizes, ["S", "M", "L"]);
    assert.deepEqual(clean.colors, ["Blue"]);
    assert.doesNotMatch(clean.cleanName, /RAFFERIZA/i);
    assert.match(clean.cleanName, /Elegant|Denim|Mini|Dress/i);
    assert.ok(!("name" in clean));
  });
});

describe("V0.12.2 TikTok AI uses clean product input", () => {
  it("prompt forbids SHEIN/sellers and raw titles", () => {
    const prompt = buildTikTokConceptPrompt({
      productCount: 1,
      formatPreference: "ai_choose",
      recentFormats: [],
      brandName: "Lee Eva's",
    });
    assert.match(prompt, /Never mention SHEIN/i);
    assert.match(prompt, /Never copy raw product titles/i);
    assert.match(prompt, /Lee Eva's/);
  });

  it("Ollama request body uses cleanName, not raw SHEIN title", async () => {
    let sentBody = "";
    const generator = new OllamaTikTokConceptGenerator({
      baseUrl: "http://ollama.test",
      model: "test",
      fetchImpl: async (_url, init) => {
        sentBody = String(init?.body ?? "");
        return new Response(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                format: "single_product_showcase",
                hook: "Would you wear it?",
                description: "Elegant denim energy",
                cta: "Comment yes or no",
              }),
            },
          }),
          { status: 200 },
        );
      },
    });

    await generator.generateConcept({
      products: [
        toTikTokProductRef({
          id: "1",
          name: "RAFFERIZA Women's Elegant Denim Mini Dress",
          category: "Dress",
          sizes: ["S"],
          colors: ["Blue"],
          primaryImage: null,
          images: [],
        }),
      ],
      formatPreference: "single_product_showcase",
      recentFormats: [],
    });

    assert.doesNotMatch(sentBody, /RAFFERIZA Women's Elegant Denim Mini Dress/);
    assert.match(sentBody, /cleanName/);
    assert.doesNotMatch(sentBody, /RAFFERIZA Women's/);
    assert.match(sentBody, /Women's Elegant Denim Mini Dress/);
  });

  it("final scrubber still removes retailer leakage from AI output", () => {
    const concept = parseAndValidateConcept(
      JSON.stringify({
        format: "single_product_showcase",
        hook: "RAFFERIZA would you wear this?",
        description: "Elegant look",
        cta: "Say yes",
      }),
      {
        products: [
          toTikTokProductRef({
            id: "1",
            name: "RAFFERIZA Women's Elegant Dress",
            sizes: [],
            colors: [],
            primaryImage: null,
            images: [],
          }),
        ],
        formatPreference: "single_product_showcase",
        recentFormats: [],
      },
    );
    assert.doesNotMatch(concept.hook, /RAFFERIZA/i);
  });

  it("Lee Eva's branding and contain object-fit remain", () => {
    assert.equal(DEFAULT_TIKTOK_BRAND_SETTINGS.brandName, "Lee Eva's");
    assert.equal(DEFAULT_TIKTOK_BRAND_SETTINGS.watermarkEnabled, true);
    const html = buildSlideHtml(
      {
        id: "s1",
        imageUrl: null,
        headline: "A",
        subheadline: "Dress",
        role: "product",
        productImageUrl: "https://cdn.example/x.jpg",
      },
      DEFAULT_TIKTOK_BRAND_SETTINGS,
    );
    assert.match(html, /Lee Eva/);
    assert.match(html, /object-fit:\s*contain/);
  });
});
