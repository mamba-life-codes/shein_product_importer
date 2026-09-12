import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTikTokConceptPrompt } from "../src/ai/tiktokConceptPrompt.js";
import { InMemoryTikTokContentRepository } from "../src/repositories/InMemoryTikTokContentRepository.js";
import {
  buildStatusTransitionPatch,
  canTransitionTikTokStatus,
  patchesForSuccessfulExport,
  TikTokStatusError,
} from "../src/tiktok/contentStatus.js";
import {
  findRecentProductUsage,
  summarizeRecentConcepts,
} from "../src/tiktok/recentUsage.js";
import {
  buildTikTokSlides,
} from "../src/tiktok/index.js";
import { resolveMarketingTitle } from "../src/products/MarketingTitle.js";
import type { TikTokContent } from "../src/tiktok/types.js";

function sampleContent(
  overrides: Partial<TikTokContent> = {},
): TikTokContent {
  const now = "2026-08-20T12:00:00.000Z";
  return {
    id: "c1",
    status: "draft",
    format: "this_or_that",
    productIds: ["p1", "p2"],
    products: [
      {
        id: "p1",
        name: "Blue Dress",
        category: "Dress",
        sizes: ["S"],
        colors: ["Blue"],
        primaryImage: null,
        images: [],
      },
      {
        id: "p2",
        name: "Red Dress",
        category: "Dress",
        sizes: ["M"],
        colors: ["Red"],
        primaryImage: null,
        images: [],
      },
    ],
    concept: {
      format: "this_or_that",
      hook: "Which vibe?",
      description: "Two looks",
      cta: "A or B?",
    },
    hook: "Which vibe?",
    description: "Two looks",
    cta: "A or B?",
    slides: [],
    tone: "trendy",
    exportedAt: null,
    postedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("V0.13 TikTok content status lifecycle", () => {
  it("defaults new content to draft with null timestamps", async () => {
    const repo = new InMemoryTikTokContentRepository();
    const created = await repo.create(sampleContent({ id: "" }));
    assert.equal(created.status, "draft");
    assert.equal(created.exportedAt, null);
    assert.equal(created.postedAt, null);
    assert.equal(created.tone, "trendy");
  });

  it("allows valid status transitions", () => {
    assert.equal(canTransitionTikTokStatus("draft", "ready"), true);
    assert.equal(canTransitionTikTokStatus("ready", "exported"), true);
    assert.equal(canTransitionTikTokStatus("exported", "posted"), true);
    assert.equal(canTransitionTikTokStatus("draft", "archived"), true);
    assert.equal(canTransitionTikTokStatus("ready", "archived"), true);
    assert.equal(canTransitionTikTokStatus("exported", "archived"), true);
    assert.equal(canTransitionTikTokStatus("posted", "exported"), true);

    const posted = buildStatusTransitionPatch("exported", "posted");
    assert.equal(posted.status, "posted");
    assert.ok(posted.postedAt);

    const exported = buildStatusTransitionPatch("ready", "exported");
    assert.equal(exported.status, "exported");
    assert.ok(exported.exportedAt);

    const unposted = buildStatusTransitionPatch("posted", "exported");
    assert.equal(unposted.status, "exported");
    assert.equal(unposted.postedAt, null);
  });

  it("rejects invalid status transitions", () => {
    assert.equal(canTransitionTikTokStatus("draft", "posted"), false);
    assert.equal(canTransitionTikTokStatus("draft", "exported"), false);
    assert.equal(canTransitionTikTokStatus("archived", "posted"), false);
    assert.throws(
      () => buildStatusTransitionPatch("draft", "posted"),
      (err: unknown) =>
        err instanceof TikTokStatusError &&
        err.code === "invalid_status_transition",
    );
  });

  it("marks exported via successful export patches", () => {
    assert.deepEqual(
      patchesForSuccessfulExport("ready").map((p) => p.status),
      ["exported"],
    );
    assert.deepEqual(
      patchesForSuccessfulExport("draft").map((p) => p.status),
      ["ready", "exported"],
    );
    assert.deepEqual(patchesForSuccessfulExport("posted"), []);
    assert.deepEqual(patchesForSuccessfulExport("archived"), []);
  });

  it("persists archive and posted statuses", async () => {
    const repo = new InMemoryTikTokContentRepository();
    const created = await repo.create(sampleContent());
    const ready = await repo.update(
      created.id,
      buildStatusTransitionPatch("draft", "ready"),
    );
    const exported = await repo.update(
      ready.id,
      buildStatusTransitionPatch("ready", "exported"),
    );
    assert.ok(exported.exportedAt);
    const posted = await repo.update(
      exported.id,
      buildStatusTransitionPatch("exported", "posted"),
    );
    assert.equal(posted.status, "posted");
    assert.ok(posted.postedAt);

    const archived = await repo.update(
      posted.id,
      buildStatusTransitionPatch("posted", "archived"),
    );
    assert.equal(archived.status, "archived");
  });
});

describe("V0.13 recent product usage + history", () => {
  it("detects recent product reuse without blocking", () => {
    const previous = sampleContent({
      id: "prev",
      createdAt: "2026-08-25T10:00:00.000Z",
      format: "top_3",
      hook: "Top picks",
      productIds: ["p1"],
      products: [
        {
          id: "p1",
          name: "Blue Dress",
          category: "Dress",
          sizes: [],
          colors: [],
          primaryImage: null,
          images: [],
        },
      ],
    });
    const warnings = findRecentProductUsage([previous], ["p1", "p9"], {
      now: new Date("2026-08-28T12:00:00.000Z"),
    });
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].productName, "Blue Dress");
    assert.equal(warnings[0].previousFormat, "top_3");
    assert.equal(warnings[0].previousCreatedAt, previous.createdAt);
  });

  it("summarizes recent concepts for generation variety", async () => {
    const repo = new InMemoryTikTokContentRepository();
    await repo.create(
      sampleContent({
        id: "a",
        format: "this_or_that",
        hook: "Hook A",
        createdAt: "2026-08-27T00:00:00.000Z",
      }),
    );
    await repo.create(
      sampleContent({
        id: "b",
        format: "color_battle",
        hook: "Hook B",
        createdAt: "2026-08-28T00:00:00.000Z",
      }),
    );
    const concepts = await repo.listRecentConcepts(5);
    assert.equal(concepts[0].format, "color_battle");
    assert.equal(concepts[0].hook, "Hook B");
    assert.deepEqual(
      summarizeRecentConcepts(await repo.list(), 1).map((c) => c.id),
      ["b"],
    );
  });

  it("includes variety context in AI prompt", () => {
    const prompt = buildTikTokConceptPrompt({
      productCount: 2,
      formatPreference: "ai_choose",
      recentFormats: ["this_or_that", "this_or_that"],
      recentConcepts: [
        {
          format: "this_or_that",
          hook: "Pick one?",
          description: "A vs B",
        },
      ],
      tone: "bold",
    });
    assert.match(prompt, /Prefer variety/i);
    assert.match(prompt, /this_or_that/);
    assert.match(prompt, /Pick one\?/);
    assert.match(prompt, /Tone: bold/i);
    assert.match(prompt, /Never mention SHEIN/i);
    assert.match(prompt, /Recent concepts to avoid repeating/i);
  });
});

describe("V0.13 retailer + marketing title regression", () => {
  it("keeps marketing titles short and retailer-free on slides", () => {
    const product = {
      id: "p1",
      name: "RAFFERIZA Women's Elegant Denim Mini Dress",
      category: "Dress",
      sizes: ["S", "M"],
      colors: ["Blue"],
      primaryImage: "https://cdn.example/x.jpg",
      images: ["https://cdn.example/x.jpg"],
    };
    const title = resolveMarketingTitle(product);
    assert.doesNotMatch(title, /RAFFERIZA|SHEIN/i);
    assert.ok(title.length <= 45);

    const slides = buildTikTokSlides({
      format: "single_product_showcase",
      concept: {
        hook: "Would you wear it?",
        description: "Denim energy",
        cta: "Comment",
      },
      products: [product],
    });
    const blob = slides.map((s) => `${s.headline} ${s.subheadline}`).join(" ");
    assert.doesNotMatch(blob, /RAFFERIZA|SHEIN/i);
    assert.notEqual(slides.find((s) => s.role === "product")?.headline, product.name);
  });
});
