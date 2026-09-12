import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  InstagramError,
  InstagramGraphClient,
  instagramPublishRequestSchema,
  publishProductToInstagram,
  selectInstagramImages,
  type InstagramClient,
  type InstagramCarouselPost,
  type InstagramPublishResult,
  type InstagramSingleImagePost,
} from "../src/instagram/index.js";
import { InMemoryProductEventRepository } from "../src/repositories/InMemoryProductEventRepository.js";
import { InMemoryProductRepository } from "../src/repositories/InMemoryProductRepository.js";
import { sheinToPersisted } from "../src/repositories/productMerge.js";
import type { SheinProduct } from "../src/types/Product.js";

class MockInstagramClient implements InstagramClient {
  singleCalls = 0;
  carouselCalls = 0;
  lastSingle: InstagramSingleImagePost | null = null;
  lastCarousel: InstagramCarouselPost | null = null;

  constructor(
    private readonly impl: {
      publishSingleImage?: (
        post: InstagramSingleImagePost,
      ) => Promise<InstagramPublishResult>;
      publishCarousel?: (
        post: InstagramCarouselPost,
      ) => Promise<InstagramPublishResult>;
    } = {},
  ) {}

  publishSingleImage(
    post: InstagramSingleImagePost,
  ): Promise<InstagramPublishResult> {
    this.singleCalls += 1;
    this.lastSingle = post;
    if (this.impl.publishSingleImage) {
      return this.impl.publishSingleImage(post);
    }
    return Promise.resolve({ mediaId: "ig-media-1", creationId: "c-1" });
  }

  publishCarousel(
    post: InstagramCarouselPost,
  ): Promise<InstagramPublishResult> {
    this.carouselCalls += 1;
    this.lastCarousel = post;
    if (this.impl.publishCarousel) {
      return this.impl.publishCarousel(post);
    }
    return Promise.resolve({
      mediaId: "ig-carousel-1",
      creationId: "c-parent",
      childCreationIds: post.imageUrls.map((_, i) => `child-${i}`),
    });
  }
}

function baseShein(overrides: Partial<SheinProduct> = {}): SheinProduct {
  return {
    id: "goods-ig-1",
    sku: "SKU-1",
    name: "Instagram Dress",
    originalPrice: 50,
    salePrice: 30,
    currency: "USD",
    attributes: [],
    primaryImage: "https://cdn.example/primary.jpg",
    images: ["https://cdn.example/a.jpg"],
    stock: true,
    category: "dress",
    aiCategory: "dress",
    aiConfidence: 0.9,
    aiReason: "looks like a dress",
    finalCategory: "dress",
    landedCost: 4000,
    calculatedPrice: 4000,
    sellingPrice: null,
    source: "shein",
    variants: [],
    sizes: ["S"],
    colors: ["Blue"],
    ...overrides,
  };
}

describe("instagramPublishRequestSchema", () => {
  const validBody = {
    product: {
      id: "1",
      name: "Dress",
      primaryImage: "https://example.com/a.jpg",
      images: [],
    },
    approvalStatus: "approved" as const,
    caption: "✨ Dress ✨\n\nDM us",
  };

  it("accepts a valid approved publish request", () => {
    assert.equal(instagramPublishRequestSchema.safeParse(validBody).success, true);
  });

  it("rejects empty caption", () => {
    assert.equal(
      instagramPublishRequestSchema.safeParse({
        ...validBody,
        caption: "   ",
      }).success,
      false,
    );
  });

  it("rejects caption longer than Instagram limit", () => {
    assert.equal(
      instagramPublishRequestSchema.safeParse({
        ...validBody,
        caption: "x".repeat(2201),
      }).success,
      false,
    );
  });
});

describe("selectInstagramImages", () => {
  it("uses images[] when available", () => {
    assert.deepEqual(
      selectInstagramImages({
        primaryImage: "https://cdn.example/primary.jpg",
        images: ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"],
      }),
      ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"],
    );
  });

  it("falls back to primaryImage", () => {
    assert.deepEqual(
      selectInstagramImages({
        primaryImage: "https://cdn.example/a.jpg",
        images: [],
      }),
      ["https://cdn.example/a.jpg"],
    );
  });

  it("dedupes and caps at 10", () => {
    const images = Array.from(
      { length: 12 },
      (_, i) => `https://cdn.example/${i + 1}.jpg`,
    );
    images.push("https://cdn.example/1.jpg");
    const selected = selectInstagramImages({ images });
    assert.equal(selected.length, 10);
    assert.equal(selected[0], "https://cdn.example/1.jpg");
    assert.equal(selected[9], "https://cdn.example/10.jpg");
  });
});

describe("InstagramGraphClient", () => {
  it("publishes a single image through create → poll → publish", async () => {
    const calls: { url: string; method: string }[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ url, method });

      if (url.includes("/media_publish")) {
        return new Response(JSON.stringify({ id: "published-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/media") && method === "POST") {
        return new Response(JSON.stringify({ id: "creation-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("creation-1") && method === "GET") {
        return new Response(JSON.stringify({ status_code: "FINISHED" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: { message: "unexpected" } }), {
        status: 500,
      });
    };

    const client = new InstagramGraphClient({
      accessToken: "token",
      igUserId: "17841400000000000",
      fetchImpl,
      pollIntervalMs: 1,
    });

    const result = await client.publishSingleImage({
      imageUrl: "https://cdn.example/a.jpg",
      caption: "Hello Instagram",
    });
    assert.equal(result.mediaId, "published-1");
    assert.equal(result.creationId, "creation-1");
    assert.ok(calls.some((c) => c.url.includes("/media") && c.method === "POST"));
    assert.ok(calls.some((c) => c.url.includes("/media_publish")));
  });

  it("publishes a carousel with child containers", async () => {
    let mediaCreates = 0;
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.includes("/media_publish")) {
        return new Response(JSON.stringify({ id: "carousel-pub" }), {
          status: 200,
        });
      }
      if (url.includes("/media") && method === "POST") {
        mediaCreates += 1;
        return new Response(JSON.stringify({ id: `c-${mediaCreates}` }), {
          status: 200,
        });
      }
      if (method === "GET") {
        return new Response(JSON.stringify({ status_code: "FINISHED" }), {
          status: 200,
        });
      }
      return new Response("{}", { status: 500 });
    };

    const client = new InstagramGraphClient({
      accessToken: "token",
      igUserId: "17841400000000000",
      fetchImpl,
      pollIntervalMs: 1,
    });

    const result = await client.publishCarousel({
      imageUrls: [
        "https://cdn.example/a.jpg",
        "https://cdn.example/b.jpg",
        "https://cdn.example/c.jpg",
      ],
      caption: "Carousel post",
    });
    assert.equal(result.mediaId, "carousel-pub");
    assert.equal(mediaCreates, 4); // 3 children + 1 parent
  });

  it("rejects missing credentials", async () => {
    const client = new InstagramGraphClient({
      accessToken: "",
      igUserId: "",
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    await assert.rejects(
      () =>
        client.publishSingleImage({
          imageUrl: "https://cdn.example/a.jpg",
          caption: "x",
        }),
      (err: unknown) =>
        err instanceof InstagramError && err.code === "missing_access_token",
    );
  });

  it("maps expired/invalid token errors", async () => {
    const client = new InstagramGraphClient({
      accessToken: "bad",
      igUserId: "17841400000000000",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            error: { message: "Invalid OAuth access token.", code: 190 },
          }),
          { status: 401 },
        ),
      pollIntervalMs: 1,
    });
    await assert.rejects(
      () =>
        client.publishSingleImage({
          imageUrl: "https://cdn.example/a.jpg",
          caption: "x",
        }),
      (err: unknown) =>
        err instanceof InstagramError && err.code === "invalid_credentials",
    );
  });

  it("maps API failures", async () => {
    const client = new InstagramGraphClient({
      accessToken: "token",
      igUserId: "17841400000000000",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ error: { message: "Something broke", code: 1 } }),
          { status: 500 },
        ),
      pollIntervalMs: 1,
    });
    await assert.rejects(
      () =>
        client.publishSingleImage({
          imageUrl: "https://cdn.example/a.jpg",
          caption: "x",
        }),
      (err: unknown) => err instanceof InstagramError && err.code === "api_error",
    );
  });
});

describe("publishProductToInstagram", () => {
  async function seedApproved() {
    const products = new InMemoryProductRepository();
    const events = new InMemoryProductEventRepository();
    const product = sheinToPersisted(baseShein(), {
      approvalStatus: "approved",
      reviewStatus: "approved",
      socialContent: {
        title: "Title",
        body: "Body",
        caption: "Exact edited caption",
      },
      published: true,
      postingStatus: "posted",
      telegramPost: {
        status: "posted",
        messageId: 42,
        messageIds: [42],
        chatId: "-1001",
      },
    });
    await products.upsertFromImport([{ product: baseShein() }]);
    await products.update(product.id, {
      approvalStatus: "approved",
      socialContent: product.socialContent,
      published: true,
      postingStatus: "posted",
      telegramPost: product.telegramPost,
    });
    return { products, events, product };
  }

  it("publishes approved product and persists Instagram success without touching Telegram", async () => {
    const { products, events, product } = await seedApproved();
    const client = new MockInstagramClient();

    const result = await publishProductToInstagram({
      request: {
        product: {
          id: product.id,
          name: product.name,
          primaryImage: product.primaryImage,
          images: product.images,
        },
        approvalStatus: "approved",
        caption: "Exact edited caption",
      },
      client,
      products,
      events,
    });

    assert.equal(result.mode, "single");
    assert.equal(client.singleCalls, 1);
    assert.equal(client.lastSingle?.caption, "Exact edited caption");

    const stored = await products.getById(product.id);
    assert.equal(stored?.instagramPublished, true);
    assert.equal(stored?.instagramPostingStatus, "published");
    assert.equal(stored?.instagramMediaId, "ig-media-1");
    assert.equal(stored?.published, true);
    assert.equal(stored?.postingStatus, "posted");
    assert.equal(stored?.telegramPost?.messageId, 42);
    assert.ok(
      events.events.some((e) => e.eventType === "instagram_published"),
    );
  });

  it("publishes carousel for 2+ images", async () => {
    const { products, events, product } = await seedApproved();
    await products.update(product.id, {
      // images live on Shein fields — update via re-upsert merge
    });
    const products2 = new InMemoryProductRepository();
    const events2 = new InMemoryProductEventRepository();
    const multi = baseShein({
      images: [
        "https://cdn.example/1.jpg",
        "https://cdn.example/2.jpg",
        "https://cdn.example/3.jpg",
      ],
    });
    await products2.upsertFromImport([{ product: multi }]);
    await products2.update(multi.id, {
      approvalStatus: "approved",
      socialContent: {
        title: "T",
        body: "B",
        caption: "Carousel caption",
      },
    });
    const client = new MockInstagramClient();
    const result = await publishProductToInstagram({
      request: {
        product: {
          id: multi.id,
          name: multi.name,
          primaryImage: multi.primaryImage,
          images: multi.images,
        },
        approvalStatus: "approved",
        caption: "Carousel caption",
      },
      client,
      products: products2,
      events: events2,
    });
    assert.equal(result.mode, "carousel");
    assert.equal(client.carouselCalls, 1);
    assert.equal(client.lastCarousel?.imageUrls.length, 3);
  });

  it("rejects pending products", async () => {
    const products = new InMemoryProductRepository();
    const events = new InMemoryProductEventRepository();
    await products.upsertFromImport([{ product: baseShein() }]);
    const client = new MockInstagramClient();
    await assert.rejects(
      () =>
        publishProductToInstagram({
          request: {
            product: {
              id: "goods-ig-1",
              name: "x",
              primaryImage: "https://cdn.example/a.jpg",
              images: [],
            },
            approvalStatus: "pending",
            caption: "caption",
          },
          client,
          products,
          events,
        }),
      (err: unknown) =>
        err instanceof InstagramError && err.code === "not_approved",
    );
    assert.equal(client.singleCalls, 0);
  });

  it("rejects rejected products", async () => {
    const products = new InMemoryProductRepository();
    const events = new InMemoryProductEventRepository();
    const client = new MockInstagramClient();
    await assert.rejects(
      () =>
        publishProductToInstagram({
          request: {
            product: {
              id: "goods-ig-1",
              name: "x",
              primaryImage: "https://cdn.example/a.jpg",
              images: [],
            },
            approvalStatus: "rejected",
            caption: "caption",
          },
          client,
          products,
          events,
        }),
      (err: unknown) =>
        err instanceof InstagramError && err.code === "not_approved",
    );
  });

  it("rejects missing caption", async () => {
    const products = new InMemoryProductRepository();
    const events = new InMemoryProductEventRepository();
    const client = new MockInstagramClient();
    await assert.rejects(
      () =>
        publishProductToInstagram({
          request: {
            product: {
              id: "goods-ig-1",
              name: "x",
              primaryImage: "https://cdn.example/a.jpg",
              images: [],
            },
            approvalStatus: "approved",
            caption: "   ",
          },
          client,
          products,
          events,
        }),
      (err: unknown) =>
        err instanceof InstagramError && err.code === "empty_caption",
    );
  });

  it("rejects missing image", async () => {
    const products = new InMemoryProductRepository();
    const events = new InMemoryProductEventRepository();
    await products.upsertFromImport([
      { product: baseShein({ primaryImage: null, images: [] }) },
    ]);
    const client = new MockInstagramClient();
    await assert.rejects(
      () =>
        publishProductToInstagram({
          request: {
            product: {
              id: "goods-ig-1",
              name: "x",
              primaryImage: null,
              images: [],
            },
            approvalStatus: "approved",
            caption: "caption",
          },
          client,
          products,
          events,
        }),
      (err: unknown) =>
        err instanceof InstagramError && err.code === "missing_image",
    );
  });

  it("persists Instagram failure without clearing Telegram state", async () => {
    const { products, events, product } = await seedApproved();
    const client = new MockInstagramClient({
      publishSingleImage: async () => {
        throw new InstagramError("rate_limit", "Instagram rate limit reached.");
      },
    });

    await assert.rejects(() =>
      publishProductToInstagram({
        request: {
          product: {
            id: product.id,
            name: product.name,
            primaryImage: product.primaryImage,
            images: product.images,
          },
          approvalStatus: "approved",
          caption: "Exact edited caption",
        },
        client,
        products,
        events,
      }),
    );

    const stored = await products.getById(product.id);
    assert.equal(stored?.instagramPublished, false);
    assert.equal(stored?.instagramPostingStatus, "failed");
    assert.match(stored?.instagramError ?? "", /rate limit/i);
    assert.equal(stored?.published, true);
    assert.equal(stored?.postingStatus, "posted");
    assert.equal(stored?.telegramPost?.messageId, 42);
    assert.ok(
      events.events.some((e) => e.eventType === "instagram_publish_failed"),
    );
  });
});
