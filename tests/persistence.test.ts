import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { SheinProduct } from "../src/types/Product.js";
import {
  bootstrapPersistence,
  createRepositories,
  InMemoryProductEventRepository,
  InMemoryProductRepository,
  mergeImportOntoExisting,
  recordEventSafe,
  setRepositoriesForTest,
  sheinToPersisted,
} from "../src/repositories/index.js";
import {
  resetCategorySettingsService,
  resetPricingSettingsService,
} from "../src/settings/index.js";

function makeSheinProduct(overrides: Partial<SheinProduct> = {}): SheinProduct {
  return {
    id: "goods-1",
    sku: "SKU-1",
    name: "Test Dress",
    originalPrice: 20,
    salePrice: 15,
    currency: "USD",
    attributes: ["Color: Red"],
    primaryImage: "https://example.com/1.jpg",
    images: ["https://example.com/1.jpg", "https://example.com/2.jpg"],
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
        sku: "SKU-1-S",
        attributes: ["Size: S", "Color: Red"],
        originalPrice: 20,
        salePrice: 15,
        currency: "USD",
        stock: true,
      },
    ],
    sizes: ["S"],
    colors: ["Red"],
    ...overrides,
  };
}

afterEach(() => {
  setRepositoriesForTest(null);
  resetCategorySettingsService();
  resetPricingSettingsService();
});

describe("V0.8 persistence repositories (in-memory)", () => {
  it("creates and reads products with variants and images", async () => {
    const repos = createRepositories("memory");
    const [created] = await repos.products.upsertFromImport([
      { product: makeSheinProduct() },
    ]);
    assert.equal(created.id, "goods-1");
    assert.equal(created.variants.length, 1);
    assert.deepEqual(created.images, [
      "https://example.com/1.jpg",
      "https://example.com/2.jpg",
    ]);

    const listed = await repos.products.list();
    assert.equal(listed.length, 1);
    const fetched = await repos.products.getById("goods-1");
    assert.ok(fetched);
    assert.equal(fetched.name, "Test Dress");
  });

  it("updates approval, content, category, and published state", async () => {
    const repos = createRepositories("memory");
    await repos.products.upsertFromImport([{ product: makeSheinProduct() }]);

    const approved = await repos.products.update("goods-1", {
      approvalStatus: "approved",
      finalCategory: "dress",
      landedCost: 2850,
      socialContent: {
        title: "Title",
        body: "Body",
        caption: "Caption",
      },
      generatedContent: {
        title: "Title",
        body: "Body",
        caption: "Caption",
      },
    });
    assert.equal(approved.approvalStatus, "approved");
    assert.equal(approved.finalCategory, "dress");
    assert.equal(approved.landedCost, 2850);
    assert.equal(approved.socialContent?.caption, "Caption");

    const published = await repos.products.update("goods-1", {
      published: true,
      postingStatus: "posted",
      telegramPost: {
        status: "posted",
        messageId: 42,
        messageIds: [42],
        mediaGroupId: null,
        chatId: "-1001",
      },
    });
    assert.equal(published.published, true);
    assert.equal(published.telegramPost?.messageId, 42);
  });

  it("upserts by source product id without creating duplicates", async () => {
    const repos = createRepositories("memory");
    await repos.products.upsertFromImport([{ product: makeSheinProduct() }]);
    await repos.products.upsertFromImport([
      {
        product: makeSheinProduct({
          name: "Updated Name",
          salePrice: 18,
        }),
      },
    ]);
    const listed = await repos.products.list();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].name, "Updated Name");
    assert.equal(listed[0].salePrice, 18);
  });

  it("protects user-edited content and published state on re-import", async () => {
    const repos = createRepositories("memory");
    await repos.products.upsertFromImport([{ product: makeSheinProduct() }]);
    await repos.products.update("goods-1", {
      approvalStatus: "approved",
      published: true,
      postingStatus: "posted",
      socialContent: {
        title: "User title",
        body: "User body",
        caption: "User edited caption",
      },
      generatedContent: {
        title: "AI title",
        body: "AI body",
        caption: "AI caption",
      },
      telegramPost: {
        status: "posted",
        messageId: 99,
        messageIds: [99],
      },
      finalCategory: "dress",
      aiCategory: "dress",
    });

    const [again] = await repos.products.upsertFromImport([
      {
        product: makeSheinProduct({
          name: "Fresh SHEIN name",
          salePrice: 12,
        }),
      },
    ]);

    assert.equal(again.name, "Fresh SHEIN name");
    assert.equal(again.salePrice, 12);
    assert.equal(again.approvalStatus, "approved");
    assert.equal(again.published, true);
    assert.equal(again.socialContent?.caption, "User edited caption");
    assert.equal(again.finalCategory, "dress");
    assert.equal(again.telegramPost?.messageId, 99);
  });

  it("mergeImportOntoExisting keeps user fields", () => {
    const existing = sheinToPersisted(makeSheinProduct(), {
      approvalStatus: "rejected",
      published: true,
      socialContent: {
        title: "t",
        body: "b",
        caption: "c",
      },
    });
    const merged = mergeImportOntoExisting(
      existing,
      makeSheinProduct({ name: "New" }),
    );
    assert.equal(merged.name, "New");
    assert.equal(merged.approvalStatus, "rejected");
    assert.equal(merged.published, true);
    assert.equal(merged.socialContent?.caption, "c");
  });

  it("persists categories and pricing settings across restart simulation", async () => {
    const repos = createRepositories("memory");
    await bootstrapPersistence(repos);
    const cats = await repos.categories.list();
    assert.ok(cats.some((c) => c.id === "dress" && c.fee === 900));
    assert.ok(cats.some((c) => c.id === "crop" && c.fee === 700));

    await repos.pricing.save({ shipmentMultiplier: 140 });
    await repos.categories.upsert({
      id: "dress",
      name: "Dress",
      enabled: true,
      fee: 950,
    });

    // Simulate process restart with same shared memory store would lose data,
    // so we keep the same repo instance as "DB" and re-bootstrap services.
    await bootstrapPersistence(repos);
    const pricing = await repos.pricing.get();
    assert.equal(pricing.shipmentMultiplier, 140);
    const dress = (await repos.categories.list()).find((c) => c.id === "dress");
    assert.equal(dress?.fee, 950);

    // Second bootstrap must not reset defaults over user settings
    const before = await repos.categories.list();
    await bootstrapPersistence(repos);
    const after = await repos.categories.list();
    assert.equal(after.length, before.length);
    assert.equal(
      after.find((c) => c.id === "dress")?.fee,
      950,
    );
  });

  it("records product events without blocking core publish on event failure", async () => {
    const repos = createRepositories("memory");
    const events = repos.events as InMemoryProductEventRepository;
    await repos.products.upsertFromImport([{ product: makeSheinProduct() }]);
    await repos.products.update("goods-1", {
      published: true,
      postingStatus: "posted",
    });

    await recordEventSafe(repos, "goods-1", "published", { messageId: 1 });
    assert.equal(events.events.length, 1);
    assert.equal(events.events[0].eventType, "published");

    events.failNext = true;
    await recordEventSafe(repos, "goods-1", "published");
    const product = await repos.products.getById("goods-1");
    assert.equal(product?.published, true);
  });

  it("InMemoryProductRepository delete removes product", async () => {
    const repo = new InMemoryProductRepository();
    await repo.upsertFromImport([{ product: makeSheinProduct() }]);
    await repo.delete("goods-1");
    assert.equal(await repo.getById("goods-1"), null);
  });
});
