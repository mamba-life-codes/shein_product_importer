import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseAndValidateConcept,
  validateProductSelection,
} from "../src/ai/GeminiTikTokConceptGenerator.js";
import { OllamaTikTokConceptGenerator } from "../src/ai/OllamaTikTokConceptGenerator.js";
import { TikTokConceptError } from "../src/ai/TikTokConceptError.js";
import type { AITikTokConceptGenerator } from "../src/ai/AITikTokConceptGenerator.js";
import type { TikTokCreativeConceptResult } from "../src/ai/tiktokConceptSchema.js";
import { InMemoryTikTokContentRepository } from "../src/repositories/InMemoryTikTokContentRepository.js";
import { LocalTikTokAssetStorage } from "../src/tiktok/storage/TikTokAssetStorage.js";
import {
  assertProductCountForFormat,
  buildSlideHtml,
  buildTikTokSlides,
  createZipArchive,
  formatsCompatibleWithCount,
  generateTikTokDraft,
  TIKTOK_FORMATS,
  toTikTokProductRef,
} from "../src/tiktok/index.js";
import { DEFAULT_TIKTOK_BRAND_SETTINGS } from "../src/settings/TikTokBrandSettingsService.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function product(overrides: Record<string, unknown> = {}) {
  return toTikTokProductRef({
    id: "p1",
    name: "Blue Dress",
    finalCategory: "dress",
    sizes: ["S", "M"],
    colors: ["Blue"],
    primaryImage: "https://cdn.example/blue.jpg",
    images: ["https://cdn.example/blue.jpg"],
    ...overrides,
  });
}

describe("TikTok formats", () => {
  it("defines expected format ids and product bounds", () => {
    assert.equal(TIKTOK_FORMATS.this_or_that.minProducts, 2);
    assert.equal(TIKTOK_FORMATS.this_or_that.maxProducts, 2);
    assert.equal(TIKTOK_FORMATS.top_3.minProducts, 3);
    assert.equal(TIKTOK_FORMATS.new_arrivals.maxProducts, 8);
    assert.ok(formatsCompatibleWithCount(2).some((f) => f.id === "this_or_that"));
  });

  it("rejects invalid product counts for a format", () => {
    assert.throws(() => assertProductCountForFormat("top_3", 2));
  });
});

describe("TikTok slide builder + renderer HTML", () => {
  it("builds this_or_that slides with authentic product images", () => {
    const a = product({ id: "a", name: "Blue Dress" });
    const b = product({
      id: "b",
      name: "Red Dress",
      primaryImage: "https://cdn.example/red.jpg",
      images: ["https://cdn.example/red.jpg"],
    });
    const slides = buildTikTokSlides({
      format: "this_or_that",
      concept: {
        hook: "Which one?",
        description: "Two vibes",
        cta: "A or B?",
      },
      products: [a, b],
    });
    assert.equal(slides[0].role, "hook");
    assert.equal(slides[1].productImageUrl, "https://cdn.example/blue.jpg");
    assert.equal(slides[2].productImageUrl, "https://cdn.example/red.jpg");
    assert.equal(slides.at(-1)?.role, "cta");
    assert.equal(slides.length, 4);
  });

  it("renders deterministic HTML with branding and product image URL", () => {
    const html = buildSlideHtml(
      {
        id: "s1",
        imageUrl: null,
        headline: "A",
        subheadline: "Blue Dress",
        role: "product",
        label: "A",
        productId: "a",
        productImageUrl: "https://cdn.example/blue.jpg",
      },
      DEFAULT_TIKTOK_BRAND_SETTINGS,
    );
    assert.match(html, /Blue Dress/);
    assert.match(html, /https:\/\/cdn\.example\/blue\.jpg/);
    assert.match(html, /Lee Eva/);
    assert.match(html, /object-fit:\s*contain/);
    assert.match(html, /1080px/);
    assert.match(html, /1350px/);
  });

  it("omits watermark when watermarkEnabled is false", () => {
    const html = buildSlideHtml(
      {
        id: "s1",
        imageUrl: null,
        headline: "Hook",
        subheadline: "Sub",
        role: "hook",
      },
      { ...DEFAULT_TIKTOK_BRAND_SETTINGS, watermarkEnabled: false },
    );
    assert.doesNotMatch(html, /Lee Eva/);
    assert.doesNotMatch(html, /class="eyebrow"/);
    assert.doesNotMatch(html, /class="brand-foot"/);
  });

  it("uses custom brand name when watermark enabled", () => {
    const html = buildSlideHtml(
      {
        id: "s1",
        imageUrl: null,
        headline: "A",
        subheadline: "Dress",
        role: "product",
        label: "A",
        productImageUrl: "https://cdn.example/x.jpg",
      },
      {
        ...DEFAULT_TIKTOK_BRAND_SETTINGS,
        brandName: "Custom Brand",
        watermarkEnabled: true,
      },
    );
    assert.match(html, /Custom Brand/);
  });
});

describe("TikTok AI concept validation", () => {
  const baseInput = {
    products: [product(), product({ id: "p2", name: "Red Dress" })],
    formatPreference: "ai_choose" as const,
    recentFormats: ["this_or_that" as const, "this_or_that" as const],
  };

  it("accepts valid AI Choose output", () => {
    const concept = parseAndValidateConcept(
      JSON.stringify({
        format: "this_or_that",
        hook: "Which vibe?",
        description: "Two dresses",
        cta: "Comment A or B",
      }),
      baseInput,
    );
    assert.equal(concept.format, "this_or_that");
  });

  it("forces manual format preference", () => {
    const concept = parseAndValidateConcept(
      JSON.stringify({
        format: "color_battle",
        hook: "x",
        description: "y",
        cta: "z",
      }),
      { ...baseInput, formatPreference: "this_or_that" },
    );
    assert.equal(concept.format, "this_or_that");
  });

  it("rejects invalid JSON / schema", () => {
    assert.throws(
      () => parseAndValidateConcept("{", baseInput),
      (err: unknown) =>
        err instanceof TikTokConceptError && err.code === "invalid_json",
    );
    assert.throws(
      () =>
        parseAndValidateConcept(
          JSON.stringify({ format: "nope", hook: "x", description: "y", cta: "z" }),
          baseInput,
        ),
      (err: unknown) =>
        err instanceof TikTokConceptError && err.code === "invalid_schema",
    );
  });

  it("rejects unsupported product counts", () => {
    assert.throws(
      () =>
        validateProductSelection({
          products: [],
          formatPreference: "ai_choose",
          recentFormats: [],
        }),
    );
  });

  it("Ollama provider parses structured concept", async () => {
    const generator = new OllamaTikTokConceptGenerator({
      baseUrl: "http://ollama.test",
      model: "test",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                format: "this_or_that",
                hook: "Pick one",
                description: "Two looks",
                cta: "A or B?",
              }),
            },
          }),
          { status: 200 },
        ),
    });
    const result = await generator.generateConcept(baseInput);
    assert.equal(result.format, "this_or_that");
  });
});

describe("TikTok content generate + persistence", () => {
  it("saves draft with rendered slide refs and supports update/delete", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "tiktok-test-"));
    try {
      const contentRepo = new InMemoryTikTokContentRepository();
      const storage = new LocalTikTokAssetStorage(dir, "/api/tiktok/assets");
      const mockAi: AITikTokConceptGenerator = {
        async generateConcept(): Promise<TikTokCreativeConceptResult> {
          return {
            format: "this_or_that",
            hook: "Which one are you choosing?",
            description: "Two elegant styles",
            cta: "A or B? Tell us below",
          };
        },
      };

      const a = product({ id: "a" });
      const b = product({
        id: "b",
        name: "Red",
        primaryImage: "https://cdn.example/red.jpg",
      });

      const content = await generateTikTokDraft({
        products: [a, b],
        approvalStatuses: { a: "approved", b: "approved" },
        formatPreference: "ai_choose",
        conceptGenerator: mockAi,
        contentRepo,
        brand: DEFAULT_TIKTOK_BRAND_SETTINGS,
        storage,
        renderFn: async () => TINY_PNG,
      });

      assert.equal(content.status, "draft");
      assert.equal(content.format, "this_or_that");
      assert.equal(content.slides.length, 4);
      assert.ok(content.slides.every((s) => s.imageUrl?.includes(content.id)));

      const listed = await contentRepo.list();
      assert.equal(listed.length, 1);

      const updated = await contentRepo.update(content.id, {
        hook: "Edited hook",
        status: "ready",
      });
      assert.equal(updated.hook, "Edited hook");
      assert.equal(updated.status, "ready");

      const recent = await contentRepo.listRecentFormats();
      assert.deepEqual(recent, ["this_or_that"]);

      await contentRepo.delete(content.id);
      assert.equal((await contentRepo.list()).length, 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects pending products", async () => {
    const contentRepo = new InMemoryTikTokContentRepository();
    const storage = new LocalTikTokAssetStorage();
    const mockAi: AITikTokConceptGenerator = {
      async generateConcept(): Promise<TikTokCreativeConceptResult> {
        return {
          format: "single_product_showcase",
          hook: "h",
          description: "d",
          cta: "c",
        };
      },
    };
    await assert.rejects(
      () =>
        generateTikTokDraft({
          products: [product()],
          approvalStatuses: { p1: "pending" },
          formatPreference: "single_product_showcase",
          conceptGenerator: mockAi,
          contentRepo,
          brand: DEFAULT_TIKTOK_BRAND_SETTINGS,
          storage,
          renderFn: async () => TINY_PNG,
        }),
      (err: unknown) =>
        err instanceof TikTokConceptError && err.code === "not_approved",
    );
  });
});

describe("TikTok zip export", () => {
  it("creates a zip containing slide files", () => {
    const zip = createZipArchive([
      { name: "slide-1.png", data: TINY_PNG },
      { name: "slide-2.png", data: TINY_PNG },
    ]);
    assert.ok(zip.length > 100);
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
  });
});
