import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cacheProductMedia,
  downloadProductImage,
  getMarketingDescription,
  getPublishableProductImages,
  LocalProductMediaStorage,
  selectOriginalProductImages,
  sha256Hex,
} from "../src/media/index.js";
import { InMemoryProductMediaAssetRepository } from "../src/repositories/InMemoryProductMediaAssetRepository.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

describe("V0.15 product media assets", () => {
  it("selects original images with order, dedupe, and max", () => {
    const urls = selectOriginalProductImages(
      {
        primaryImage: "https://cdn.example/a.jpg",
        images: [
          "https://cdn.example/a.jpg",
          "https://cdn.example/b.jpg",
          "//cdn.example/c.jpg",
          "https://cdn.example/b.jpg",
        ],
      },
      10,
    );
    assert.deepEqual(urls, [
      "https://cdn.example/a.jpg",
      "https://cdn.example/b.jpg",
      "https://cdn.example/c.jpg",
    ]);
  });

  it("falls back to original URLs when no cached assets exist", async () => {
    const repo = new InMemoryProductMediaAssetRepository();
    const urls = await getPublishableProductImages({
      product: {
        id: "p1",
        images: ["https://cdn.example/one.jpg"],
        primaryImage: null,
      },
      mediaRepo: repo,
      max: 10,
    });
    assert.deepEqual(urls, ["https://cdn.example/one.jpg"]);
  });

  it("downloads, stores, dedupes by sha256, and prefers cached URLs", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "product-media-"));
    try {
      const repo = new InMemoryProductMediaAssetRepository();
      const storage = new LocalProductMediaStorage(dir, "/api/product-media");
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      );

      const fetchImpl: typeof fetch = async () =>
        new Response(png, {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });

      const first = await cacheProductMedia({
        product: {
          id: "p1",
          images: ["https://cdn.example/look.png"],
        },
        mediaRepo: repo,
        storage,
        fetchImpl,
      });
      assert.equal(first.length, 1);
      assert.equal(first[0]?.status, "ready");
      assert.ok(first[0]?.publicUrl?.includes("/api/product-media/"));
      assert.equal(first[0]?.sha256, sha256Hex(png));

      const second = await cacheProductMedia({
        product: {
          id: "p2",
          images: ["https://cdn.example/same-bytes.png"],
        },
        mediaRepo: repo,
        storage,
        fetchImpl,
      });
      assert.equal(second[0]?.status, "ready");
      assert.equal(second[0]?.publicUrl, first[0]?.publicUrl);

      const publishable = await getPublishableProductImages({
        product: { id: "p1", images: ["https://cdn.example/look.png"] },
        mediaRepo: repo,
      });
      assert.deepEqual(publishable, [first[0]!.publicUrl!]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("records failed downloads without throwing the whole batch", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "product-media-fail-"));
    try {
      const repo = new InMemoryProductMediaAssetRepository();
      const storage = new LocalProductMediaStorage(dir, "/api/product-media");
      const fetchImpl: typeof fetch = async () =>
        new Response("nope", { status: 404 });

      const results = await cacheProductMedia({
        product: {
          id: "p3",
          images: ["https://cdn.example/missing.jpg"],
        },
        mediaRepo: repo,
        storage,
        fetchImpl,
      });
      assert.equal(results[0]?.status, "failed");
      assert.match(results[0]?.error ?? "", /Unable to download|404/i);

      const publishable = await getPublishableProductImages({
        product: {
          id: "p3",
          images: ["https://cdn.example/missing.jpg"],
        },
        mediaRepo: repo,
      });
      assert.deepEqual(publishable, ["https://cdn.example/missing.jpg"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects non-image downloads", async () => {
    await assert.rejects(
      () =>
        downloadProductImage("https://cdn.example/x.html", {
          fetchImpl: async () =>
            new Response("<html></html>", {
              status: 200,
              headers: { "Content-Type": "text/html" },
            }),
        }),
      /not an image/i,
    );
  });

  it("reads marketing description from socialContent.body without AI", () => {
    assert.equal(
      getMarketingDescription({
        socialContent: { body: "Elegant everyday look" },
      }),
      "Elegant everyday look",
    );
    assert.equal(getMarketingDescription({ socialContent: null }), null);
  });
});
