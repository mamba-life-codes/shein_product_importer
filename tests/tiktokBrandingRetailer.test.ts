import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAndValidateConcept } from "../src/ai/GeminiTikTokConceptGenerator.js";
import { OllamaTikTokConceptGenerator } from "../src/ai/OllamaTikTokConceptGenerator.js";
import { buildTikTokConceptPrompt } from "../src/ai/tiktokConceptPrompt.js";
import {
  DEFAULT_TIKTOK_BRAND_SETTINGS,
  TikTokBrandSettingsService,
} from "../src/settings/TikTokBrandSettingsService.js";
import { InMemoryTikTokBrandSettingsRepository } from "../src/repositories/InMemoryTikTokBrandSettingsRepository.js";
import { InMemoryTikTokContentRepository } from "../src/repositories/InMemoryTikTokContentRepository.js";
import {
  collectRetailerTokensFromProducts,
  extractLeadingRetailerTokens,
  sanitizeProductNameForAi,
  scrubConceptRetailerNames,
  toTikTokProductRef,
} from "../src/tiktok/index.js";

describe("V0.12.1 TikTok branding defaults", () => {
  it("defaults brandName to Lee Eva's with watermark enabled", () => {
    assert.equal(DEFAULT_TIKTOK_BRAND_SETTINGS.brandName, "Lee Eva's");
    assert.equal(DEFAULT_TIKTOK_BRAND_SETTINGS.watermarkEnabled, true);
    const service = new TikTokBrandSettingsService();
    assert.equal(service.get().brandName, "Lee Eva's");
    assert.equal(service.get().watermarkEnabled, true);
  });

  it("persists custom brand and watermark toggle in memory repo", async () => {
    const repo = new InMemoryTikTokBrandSettingsRepository();
    const saved = await repo.save({
      ...DEFAULT_TIKTOK_BRAND_SETTINGS,
      brandName: "Studio X",
      watermarkEnabled: false,
    });
    assert.equal(saved.brandName, "Studio X");
    assert.equal(saved.watermarkEnabled, false);
    const loaded = await repo.get();
    assert.equal(loaded.brandName, "Studio X");
    assert.equal(loaded.watermarkEnabled, false);
  });

  it("does not rewrite existing TikTok content when branding changes", async () => {
    const contentRepo = new InMemoryTikTokContentRepository();
    const now = new Date().toISOString();
    const created = await contentRepo.create({
      id: "existing-1",
      status: "ready",
      format: "single_product_showcase",
      productIds: ["p1"],
      products: [
        toTikTokProductRef({
          id: "p1",
          name: "Dress",
          primaryImage: "https://cdn.example/a.jpg",
          images: [],
          sizes: [],
          colors: [],
        }),
      ],
      concept: {
        format: "single_product_showcase",
        hook: "Old hook",
        description: "Old description",
        cta: "Old cta",
      },
      hook: "Old hook",
      description: "Old description",
      cta: "Old cta",
      slides: [
        {
          id: "s1",
          imageUrl: "/api/tiktok/assets/existing-1/s1.png",
          headline: "Old hook",
          subheadline: "Old description",
          role: "hook",
        },
      ],
      tone: "trendy",
      exportedAt: null,
      postedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const brandRepo = new InMemoryTikTokBrandSettingsRepository();
    await brandRepo.save({
      ...DEFAULT_TIKTOK_BRAND_SETTINGS,
      brandName: "Changed Brand",
    });

    const again = await contentRepo.getById(created.id);
    assert.equal(again?.hook, "Old hook");
    assert.equal(again?.slides[0]?.imageUrl, created.slides[0].imageUrl);
    assert.equal((await brandRepo.get()).brandName, "Changed Brand");
  });
});

describe("V0.12.1 SHEIN retailer protection", () => {
  it("extracts leading storefront tokens and preserves fashion descriptors", () => {
    assert.deepEqual(
      extractLeadingRetailerTokens("Rafferiza Elegant Blue Dress"),
      ["Rafferiza"],
    );
    assert.deepEqual(extractLeadingRetailerTokens("Firerie Floral Midi Skirt"), [
      "Firerie",
    ]);
    assert.deepEqual(extractLeadingRetailerTokens("Elegant Blue Dress"), []);
    assert.deepEqual(extractLeadingRetailerTokens("Pink Oversized Denim Jacket"), []);
    assert.equal(
      sanitizeProductNameForAi("Rafferiza Elegant Blue Dress"),
      "Elegant Blue Dress",
    );
  });

  it("scrubs retailer names from AI concept output", () => {
    const retailers = collectRetailerTokensFromProducts([
      { name: "Rafferiza Elegant Blue Dress" },
      { name: "Firerie Red Top" },
    ]);
    assert.ok(retailers.includes("Rafferiza"));
    assert.ok(retailers.includes("Firerie"));

    const cleaned = scrubConceptRetailerNames(
      {
        format: "this_or_that" as const,
        hook: "Rafferiza or Firerie — which vibe?",
        description: "Two elegant looks from Rafferiza and Firerie.",
        cta: "Comment Rafferiza or Firerie",
      },
      retailers,
    );
    assert.doesNotMatch(cleaned.hook, /Rafferiza|Firerie/i);
    assert.doesNotMatch(cleaned.description, /Rafferiza|Firerie/i);
    assert.doesNotMatch(cleaned.cta, /Rafferiza|Firerie/i);
    assert.match(cleaned.description, /elegant/i);
  });

  it("prompt instructs AI never to mention SHEIN seller names", () => {
    const prompt = buildTikTokConceptPrompt({
      productCount: 2,
      formatPreference: "ai_choose",
      recentFormats: [],
    });
    assert.match(prompt, /Never mention SHEIN/i);
    assert.match(prompt, /seller|storefront|shop/i);
  });

  it("parseAndValidateConcept strips seller names after generation", () => {
    const concept = parseAndValidateConcept(
      JSON.stringify({
        format: "this_or_that",
        hook: "Rafferiza which one?",
        description: "Firerie vibes vs classic style",
        cta: "Pick Rafferiza or the other",
      }),
      {
        products: [
          toTikTokProductRef({
            id: "1",
            name: "Rafferiza Elegant Blue Dress",
            sizes: [],
            colors: ["Blue"],
            primaryImage: null,
            images: [],
          }),
          toTikTokProductRef({
            id: "2",
            name: "Firerie Red Top",
            sizes: [],
            colors: ["Red"],
            primaryImage: null,
            images: [],
          }),
        ],
        formatPreference: "ai_choose",
        recentFormats: [],
      },
    );
    assert.doesNotMatch(concept.hook, /Rafferiza/i);
    assert.doesNotMatch(concept.description, /Firerie/i);
    assert.doesNotMatch(concept.cta, /Rafferiza/i);
  });

  it("Ollama path also sanitizes names before the request and scrubs output", async () => {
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
                format: "this_or_that",
                hook: "Rafferiza pick?",
                description: "Elegant looks",
                cta: "Comment below",
              }),
            },
          }),
          { status: 200 },
        );
      },
    });

    const result = await generator.generateConcept({
      products: [
        toTikTokProductRef({
          id: "1",
          name: "Rafferiza Elegant Blue Dress",
          sizes: ["S"],
          colors: ["Blue"],
          primaryImage: null,
          images: [],
        }),
        toTikTokProductRef({
          id: "2",
          name: "Casual Red Top",
          sizes: ["M"],
          colors: ["Red"],
          primaryImage: null,
          images: [],
        }),
      ],
      formatPreference: "ai_choose",
      recentFormats: [],
    });

    assert.doesNotMatch(sentBody, /"name":"Rafferiza Elegant Blue Dress"/);
    assert.match(sentBody, /cleanName/);
    assert.match(sentBody, /Elegant Blue Dress/);
    assert.doesNotMatch(result.hook, /Rafferiza/i);
  });
});
