import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseAndValidatePlan,
  validatePlanProductSelection,
} from "../src/ai/GeminiTikTokPlanGenerator.js";
import { buildTikTokPlanPrompt } from "../src/ai/tiktokPlanPrompt.js";
import { TikTokConceptError } from "../src/ai/TikTokConceptError.js";
import { InMemoryTikTokContentPlanRepository } from "../src/repositories/InMemoryTikTokContentPlanRepository.js";
import { InMemoryTikTokContentRepository } from "../src/repositories/InMemoryTikTokContentRepository.js";
import { LocalTikTokAssetStorage } from "../src/tiktok/storage/TikTokAssetStorage.js";
import {
  createTikTokContentPlan,
  generateAllPlanItems,
  generatePostFromPlanItem,
  PLAN_BATCH_CONCURRENCY,
  PLAN_DEFAULT_POSTS,
  PLAN_MAX_POSTS,
  PLAN_MAX_PRODUCTS,
  PLAN_MIN_PRODUCTS,
} from "../src/tiktok/index.js";
import type { AITikTokPlanGenerator } from "../src/ai/AITikTokPlanGenerator.js";
import type { AITikTokConceptGenerator } from "../src/ai/AITikTokConceptGenerator.js";
import type { TikTokCreativeConceptResult } from "../src/ai/tiktokConceptSchema.js";
import { DEFAULT_TIKTOK_BRAND_SETTINGS } from "../src/settings/TikTokBrandSettingsService.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function makeProduct(id: string, name: string) {
  return {
    id,
    name,
    finalCategory: "Dress",
    category: "Dress",
    sizes: ["S", "M"],
    colors: ["Blue"],
    primaryImage: `https://cdn.example/${id}.jpg`,
    images: [`https://cdn.example/${id}.jpg`],
    approvalStatus: "approved" as const,
  };
}

describe("V0.14 TikTok content planner schema", () => {
  const baseProducts = [
    makeProduct("1", "RAFFERIZA Elegant Denim Mini Dress"),
    makeProduct("2", "Casual Pink Dress"),
    makeProduct("3", "Oversized Denim Jacket"),
  ];

  it("validates a correct plan and scrubs retailers from hooks", () => {
    const result = parseAndValidatePlan(
      JSON.stringify({
        posts: [
          {
            format: "this_or_that",
            productIds: ["1", "2"],
            hook: "RAFFERIZA which one?",
            reason: "Contrast styles",
          },
          {
            format: "would_you_wear_it",
            productIds: ["3"],
            hook: "Would you wear this?",
            reason: "Single hero look",
          },
          {
            format: "top_3",
            productIds: ["1", "2", "3"],
            hook: "Top 3",
            reason: "Showcase trio",
          },
        ],
      }),
      {
        products: baseProducts,
        requestedPostCount: 3,
      },
    );
    assert.equal(result.posts.length, 3);
    assert.doesNotMatch(result.posts[0].hook, /RAFFERIZA/i);
  });

  it("coerces mismatched format/product counts instead of failing the plan", () => {
    const result = parseAndValidatePlan(
      JSON.stringify({
        posts: [
          {
            format: "top_3",
            productIds: ["1", "2"],
            hook: "Which two?",
            reason: "AI mismatched bounds",
          },
          {
            format: "would_you_wear_it",
            productIds: ["3"],
            hook: "Wear it?",
            reason: "Hero",
          },
          {
            format: "this_or_that",
            productIds: ["1", "2", "3"],
            hook: "Trio",
            reason: "Too many for this_or_that",
          },
        ],
      }),
      {
        products: baseProducts,
        requestedPostCount: 3,
      },
    );
    assert.equal(result.posts[0].format, "this_or_that");
    assert.equal(result.posts[1].format, "would_you_wear_it");
    assert.equal(result.posts[2].format, "top_3");
  });

  it("rejects invalid formats and unknown product ids", () => {
    assert.throws(
      () =>
        parseAndValidatePlan(
          JSON.stringify({
            posts: [
              {
                format: "not_a_format",
                productIds: ["1"],
                hook: "x",
                reason: "y",
              },
              {
                format: "this_or_that",
                productIds: ["1", "2"],
                hook: "a",
                reason: "b",
              },
              {
                format: "top_3",
                productIds: ["1", "2", "3"],
                hook: "c",
                reason: "d",
              },
            ],
          }),
          { products: baseProducts, requestedPostCount: 3 },
        ),
      (err: unknown) => err instanceof TikTokConceptError,
    );

    assert.throws(
      () =>
        parseAndValidatePlan(
          JSON.stringify({
            posts: [
              {
                format: "this_or_that",
                productIds: ["1", "999"],
                hook: "a",
                reason: "b",
              },
              {
                format: "would_you_wear_it",
                productIds: ["2"],
                hook: "c",
                reason: "d",
              },
              {
                format: "top_3",
                productIds: ["1", "2", "3"],
                hook: "e",
                reason: "f",
              },
            ],
          }),
          { products: baseProducts, requestedPostCount: 3 },
        ),
      (err: unknown) =>
        err instanceof TikTokConceptError && err.code === "invalid_schema",
    );
  });

  it("enforces 2–20 product selection bounds", () => {
    assert.throws(
      () => validatePlanProductSelection([{ id: "1" }]),
      (err: unknown) =>
        err instanceof TikTokConceptError &&
        err.message.includes(String(PLAN_MIN_PRODUCTS)),
    );
    assert.throws(
      () =>
        validatePlanProductSelection(
          Array.from({ length: PLAN_MAX_PRODUCTS + 1 }, (_, i) => ({
            id: String(i),
          })),
        ),
      (err: unknown) =>
        err instanceof TikTokConceptError &&
        err.message.includes(String(PLAN_MAX_PRODUCTS)),
    );
  });

  it("defaults to 3 posts and allows up to 5 in the prompt", () => {
    assert.equal(PLAN_DEFAULT_POSTS, 3);
    assert.equal(PLAN_MAX_POSTS, 5);
    const prompt = buildTikTokPlanPrompt({
      productCount: 6,
      requestedPostCount: 4,
      recentFormats: ["this_or_that"],
      recentConcepts: [
        { format: "this_or_that", hook: "Old hook", description: "Old" },
      ],
      recentProductUsage: [
        {
          productId: "1",
          previousFormat: "top_3",
          previousCreatedAt: "2026-08-01T00:00:00.000Z",
        },
      ],
    });
    assert.match(prompt, /Propose exactly 4/);
    assert.match(prompt, /Prefer variety/);
    assert.match(prompt, /Never invent prices/);
    assert.match(prompt, /Never mention SHEIN/);
    assert.doesNotMatch(prompt, /source price|landed cost|selling price/i);
  });
});

describe("V0.14 plan persistence and generation", () => {
  it("persists a plan and links generated content", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "tiktok-plan-"));
    try {
      const planRepo = new InMemoryTikTokContentPlanRepository();
      const contentRepo = new InMemoryTikTokContentRepository();
      const storage = new LocalTikTokAssetStorage(dir, "/api/tiktok/assets");

      const planAi: AITikTokPlanGenerator = {
        async generatePlan() {
          return {
            posts: [
              {
                format: "this_or_that",
                productIds: ["1", "2"],
                hook: "Which vibe?",
                reason: "Contrast",
              },
              {
                format: "would_you_wear_it",
                productIds: ["3"],
                hook: "Wear it?",
                reason: "Hero",
              },
              {
                format: "top_3",
                productIds: ["1", "2", "3"],
                hook: "Top three",
                reason: "Trio",
              },
            ],
          };
        },
      };

      const products = [
        makeProduct("1", "Dress A"),
        makeProduct("2", "Dress B"),
        makeProduct("3", "Jacket"),
      ];

      const plan = await createTikTokContentPlan({
        products,
        requestedPostCount: 3,
        planGenerator: planAi,
        contentRepo,
        planRepo,
      });

      assert.equal(plan.posts.length, 3);
      assert.equal(plan.status, "ready");
      assert.equal((await planRepo.list()).length, 1);

      const conceptAi: AITikTokConceptGenerator = {
        async generateConcept(): Promise<TikTokCreativeConceptResult> {
          return {
            format: "this_or_that",
            hook: "Generated hook",
            description: "Desc",
            cta: "CTA",
          };
        },
      };

      const productsById = new Map(products.map((p) => [p.id, p]));
      const { plan: next, content } = await generatePostFromPlanItem({
        plan,
        itemId: plan.posts[0].id,
        productsById,
        conceptGenerator: conceptAi,
        contentRepo,
        planRepo,
        brand: DEFAULT_TIKTOK_BRAND_SETTINGS,
        storage,
        renderFn: async () => TINY_PNG,
      });

      assert.equal(content.planId, plan.id);
      assert.equal(content.planItemId, plan.posts[0].id);
      assert.equal(next.posts[0].status, "complete");
      assert.equal(next.posts[0].generatedContentId, content.id);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("runs batch generation with concurrency 2 and continues after failures", async () => {
    assert.equal(PLAN_BATCH_CONCURRENCY, 2);
    const dir = await mkdtemp(path.join(tmpdir(), "tiktok-batch-"));
    try {
      const planRepo = new InMemoryTikTokContentPlanRepository();
      const contentRepo = new InMemoryTikTokContentRepository();
      const storage = new LocalTikTokAssetStorage(dir, "/api/tiktok/assets");
      const products = [
        makeProduct("1", "Dress A"),
        makeProduct("2", "Dress B"),
        makeProduct("3", "Jacket"),
      ];

      const planAi: AITikTokPlanGenerator = {
        async generatePlan() {
          return {
            posts: [
              {
                format: "this_or_that",
                productIds: ["1", "2"],
                hook: "A",
                reason: "r1",
              },
              {
                format: "would_you_wear_it",
                productIds: ["3"],
                hook: "B",
                reason: "r2",
              },
              {
                format: "top_3",
                productIds: ["1", "2", "3"],
                hook: "C",
                reason: "r3",
              },
            ],
          };
        },
      };

      const plan = await createTikTokContentPlan({
        products,
        requestedPostCount: 3,
        planGenerator: planAi,
        contentRepo,
        planRepo,
      });

      let calls = 0;
      const conceptAi: AITikTokConceptGenerator = {
        async generateConcept(input): Promise<TikTokCreativeConceptResult> {
          calls += 1;
          // Keep generation overlapping so concurrency stays at 2.
          await new Promise((r) => setTimeout(r, 30));
          if (input.formatPreference === "would_you_wear_it") {
            throw new TikTokConceptError("provider_error", "Simulated failure");
          }
          const format =
            input.formatPreference && input.formatPreference !== "ai_choose"
              ? input.formatPreference
              : "this_or_that";
          return {
            format,
            hook: "H",
            description: "D",
            cta: "C",
          };
        },
      };

      const { plan: next, results } = await generateAllPlanItems({
        plan,
        itemIds: plan.posts.map((p) => p.id),
        productsById: new Map(products.map((p) => [p.id, p])),
        conceptGenerator: conceptAi,
        contentRepo,
        planRepo,
        brand: DEFAULT_TIKTOK_BRAND_SETTINGS,
        storage,
        concurrency: PLAN_BATCH_CONCURRENCY,
        renderFn: async () => TINY_PNG,
      });

      assert.equal(results.filter((r) => r.ok).length, 2);
      assert.equal(results.filter((r) => !r.ok).length, 1);
      assert.equal(next.posts.filter((p) => p.status === "complete").length, 2);
      assert.equal(next.posts.filter((p) => p.status === "failed").length, 1);
      assert.ok(calls >= 3);

      // Retry failed only
      const failed = next.posts.find((p) => p.status === "failed");
      assert.ok(failed);
      const conceptAiRetry: AITikTokConceptGenerator = {
        async generateConcept(): Promise<TikTokCreativeConceptResult> {
          return {
            format: "would_you_wear_it",
            hook: "Retry hook",
            description: "D",
            cta: "C",
          };
        },
      };
      const { plan: afterRetry } = await generatePostFromPlanItem({
        plan: next,
        itemId: failed!.id,
        productsById: new Map(products.map((p) => [p.id, p])),
        conceptGenerator: conceptAiRetry,
        contentRepo,
        planRepo,
        brand: DEFAULT_TIKTOK_BRAND_SETTINGS,
        storage,
        renderFn: async () => TINY_PNG,
      });
      assert.equal(
        afterRetry.posts.find((p) => p.id === failed!.id)?.status,
        "complete",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
