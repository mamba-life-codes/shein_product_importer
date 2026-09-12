import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  resolvePublishImageUrl,
  selectTelegramImages,
  telegramPublishRequestSchema,
} from "../src/telegram/publishSchema.js";
import { TelegramBotClient } from "../src/telegram/TelegramBotClient.js";
import { TelegramError } from "../src/telegram/TelegramError.js";
import type {
  TelegramClient,
  TelegramMediaGroupPost,
  TelegramPhotoPost,
  TelegramSendResult,
} from "../src/telegram/TelegramClient.js";

class MockTelegramClient implements TelegramClient {
  lastPhotoPost: TelegramPhotoPost | null = null;
  lastMediaGroupPost: TelegramMediaGroupPost | null = null;
  photoCalls = 0;
  mediaGroupCalls = 0;

  constructor(
    private readonly impl: {
      sendPhoto?: (post: TelegramPhotoPost) => Promise<TelegramSendResult>;
      sendMediaGroup?: (
        post: TelegramMediaGroupPost,
      ) => Promise<TelegramSendResult>;
    } = {},
  ) {}

  sendPhotoWithCaption(post: TelegramPhotoPost): Promise<TelegramSendResult> {
    this.photoCalls += 1;
    this.lastPhotoPost = post;
    if (this.impl.sendPhoto) {
      return this.impl.sendPhoto(post);
    }
    return Promise.resolve({
      messageId: 1,
      chatId: "-1001",
      messageIds: [1],
      mediaGroupId: null,
    });
  }

  sendMediaGroup(post: TelegramMediaGroupPost): Promise<TelegramSendResult> {
    this.mediaGroupCalls += 1;
    this.lastMediaGroupPost = post;
    if (this.impl.sendMediaGroup) {
      return this.impl.sendMediaGroup(post);
    }
    return Promise.resolve({
      messageId: 10,
      chatId: "-1001",
      messageIds: post.imageUrls.map((_, i) => 10 + i),
      mediaGroupId: "mg-1",
    });
  }
}

describe("telegramPublishRequestSchema", () => {
  const validBody = {
    product: {
      id: "1",
      name: "Dress",
      calculatedPrice: 4150,
      currency: "ETB",
      sizes: ["S"],
      colors: ["Blue"],
      primaryImage: "https://example.com/a.jpg",
      images: [],
    },
    approvalStatus: "approved" as const,
    caption: "✨ Dress ✨\n\nDM us",
  };

  it("accepts a valid approved publish request", () => {
    const parsed = telegramPublishRequestSchema.safeParse(validBody);
    assert.equal(parsed.success, true);
  });

  it("rejects empty caption", () => {
    const parsed = telegramPublishRequestSchema.safeParse({
      ...validBody,
      caption: "   ",
    });
    assert.equal(parsed.success, false);
  });

  it("rejects caption longer than Telegram photo limit", () => {
    const parsed = telegramPublishRequestSchema.safeParse({
      ...validBody,
      caption: "x".repeat(1025),
    });
    assert.equal(parsed.success, false);
  });
});

describe("resolvePublishImageUrl", () => {
  it("prefers primaryImage", () => {
    assert.equal(
      resolvePublishImageUrl({
        primaryImage: "https://cdn.example/a.jpg",
        images: ["https://cdn.example/b.jpg"],
      }),
      "https://cdn.example/a.jpg",
    );
  });

  it("falls back to images[0]", () => {
    assert.equal(
      resolvePublishImageUrl({
        primaryImage: null,
        images: ["https://cdn.example/b.jpg"],
      }),
      "https://cdn.example/b.jpg",
    );
  });

  it("normalizes protocol-relative URLs", () => {
    assert.equal(
      resolvePublishImageUrl({
        primaryImage: "//img.ltwebstatic.com/x.jpg",
        images: [],
      }),
      "https://img.ltwebstatic.com/x.jpg",
    );
  });

  it("returns null when missing image", () => {
    assert.equal(
      resolvePublishImageUrl({ primaryImage: null, images: [] }),
      null,
    );
  });
});

describe("selectTelegramImages", () => {
  it("uses images[] when available (single → sendPhoto path)", () => {
    assert.deepEqual(
      selectTelegramImages({
        primaryImage: "https://cdn.example/primary.jpg",
        images: ["https://cdn.example/a.jpg"],
      }),
      ["https://cdn.example/a.jpg"],
    );
  });

  it("uses multiple images for media group path", () => {
    assert.deepEqual(
      selectTelegramImages({
        primaryImage: "https://cdn.example/primary.jpg",
        images: [
          "https://cdn.example/a.jpg",
          "https://cdn.example/b.jpg",
          "https://cdn.example/c.jpg",
        ],
      }),
      [
        "https://cdn.example/a.jpg",
        "https://cdn.example/b.jpg",
        "https://cdn.example/c.jpg",
      ],
    );
  });

  it("falls back to primaryImage when images[] is empty", () => {
    assert.deepEqual(
      selectTelegramImages({
        primaryImage: "https://cdn.example/a.jpg",
        images: [],
      }),
      ["https://cdn.example/a.jpg"],
    );
  });

  it("falls back to primaryImage when images[] is missing", () => {
    assert.deepEqual(
      selectTelegramImages({
        primaryImage: "https://cdn.example/a.jpg",
      }),
      ["https://cdn.example/a.jpg"],
    );
  });

  it("removes empty/invalid URLs", () => {
    assert.deepEqual(
      selectTelegramImages({
        primaryImage: null,
        images: ["", "  ", "not-a-url", "https://cdn.example/ok.jpg", "ftp://x"],
      }),
      ["https://cdn.example/ok.jpg"],
    );
  });

  it("removes duplicate URLs preserving order", () => {
    assert.deepEqual(
      selectTelegramImages({
        images: [
          "https://cdn.example/a.jpg",
          "https://cdn.example/b.jpg",
          "https://cdn.example/a.jpg",
          "https://cdn.example/c.jpg",
        ],
      }),
      [
        "https://cdn.example/a.jpg",
        "https://cdn.example/b.jpg",
        "https://cdn.example/c.jpg",
      ],
    );
  });

  it("caps at 10 images (eleven → first ten)", () => {
    const images = Array.from(
      { length: 11 },
      (_, i) => `https://cdn.example/${i + 1}.jpg`,
    );
    const selected = selectTelegramImages({ images });
    assert.equal(selected.length, 10);
    assert.equal(selected[0], "https://cdn.example/1.jpg");
    assert.equal(selected[9], "https://cdn.example/10.jpg");
  });

  it("returns empty when no valid image", () => {
    assert.deepEqual(
      selectTelegramImages({ primaryImage: null, images: [] }),
      [],
    );
  });
});

describe("MockTelegramClient publish rules", () => {
  it("one image uses sendPhoto with exact caption and channel semantics", async () => {
    const edited = "EDITED CAPTION — do not change me";
    const client = new MockTelegramClient({
      sendPhoto: async (post) => {
        assert.equal(post.caption, edited);
        assert.equal(post.imageUrl, "https://example.com/a.jpg");
        return { messageId: 42, chatId: "-1001", messageIds: [42] };
      },
    });

    const images = selectTelegramImages({
      images: ["https://example.com/a.jpg"],
    });
    assert.equal(images.length, 1);
    const result = await client.sendPhotoWithCaption({
      imageUrl: images[0],
      caption: edited,
    });
    assert.equal(result.messageId, 42);
    assert.equal(client.photoCalls, 1);
    assert.equal(client.mediaGroupCalls, 0);
    assert.equal(client.lastPhotoPost?.caption, edited);
  });

  it("two images uses sendMediaGroup; caption only on first conceptually", async () => {
    const caption = "Exact album caption";
    const client = new MockTelegramClient({
      sendMediaGroup: async (post) => {
        assert.equal(post.caption, caption);
        assert.deepEqual(post.imageUrls, [
          "https://example.com/a.jpg",
          "https://example.com/b.jpg",
        ]);
        return {
          messageId: 10,
          chatId: "-1001",
          messageIds: [10, 11],
          mediaGroupId: "mg-x",
        };
      },
    });

    const images = selectTelegramImages({
      images: ["https://example.com/a.jpg", "https://example.com/b.jpg"],
    });
    assert.equal(images.length, 2);
    const result = await client.sendMediaGroup({ imageUrls: images, caption });
    assert.equal(client.photoCalls, 0);
    assert.equal(client.mediaGroupCalls, 1);
    assert.deepEqual(result.messageIds, [10, 11]);
  });

  it("maps Telegram API failure", async () => {
    const client = new MockTelegramClient({
      sendPhoto: async () => {
        throw new TelegramError("api_error", "Telegram API failure: boom");
      },
    });
    await assert.rejects(
      () =>
        client.sendPhotoWithCaption({
          imageUrl: "https://example.com/a.jpg",
          caption: "hi",
        }),
      (err: unknown) => err instanceof TelegramError && err.code === "api_error",
    );
  });
});

describe("TelegramBotClient with mocked fetch", () => {
  it("successful sendPhoto returns messageId", async () => {
    const client = new TelegramBotClient({
      botToken: "123:ABC",
      channelId: "-100999",
      fetchImpl: async (url, init) => {
        assert.match(String(url), /sendPhoto$/);
        const body = JSON.parse(String(init?.body));
        assert.equal(body.caption, "Exact edited caption");
        assert.equal(body.photo, "https://example.com/dress.jpg");
        assert.equal(body.chat_id, "-100999");
        return new Response(
          JSON.stringify({
            ok: true,
            result: { message_id: 77, chat: { id: -100999 } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const result = await client.sendPhotoWithCaption({
      imageUrl: "https://example.com/dress.jpg",
      caption: "Exact edited caption",
    });
    assert.equal(result.messageId, 77);
    assert.deepEqual(result.messageIds, [77]);
  });

  it("two images → sendMediaGroup with caption on first item only", async () => {
    const client = new TelegramBotClient({
      botToken: "123:ABC",
      channelId: "-100999",
      fetchImpl: async (url, init) => {
        assert.match(String(url), /sendMediaGroup$/);
        const body = JSON.parse(String(init?.body));
        assert.equal(body.chat_id, "-100999");
        assert.equal(body.media.length, 2);
        assert.equal(body.media[0].caption, "Album caption");
        assert.equal(body.media[0].type, "photo");
        assert.equal(body.media[0].media, "https://example.com/1.jpg");
        assert.equal(body.media[1].caption, undefined);
        assert.equal(body.media[1].media, "https://example.com/2.jpg");
        return new Response(
          JSON.stringify({
            ok: true,
            result: [
              {
                message_id: 1,
                media_group_id: "mg-22",
                chat: { id: -100999 },
              },
              {
                message_id: 2,
                media_group_id: "mg-22",
                chat: { id: -100999 },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const result = await client.sendMediaGroup({
      imageUrls: [
        "https://example.com/1.jpg",
        "https://example.com/2.jpg",
      ],
      caption: "Album caption",
    });
    assert.equal(result.messageId, 1);
    assert.deepEqual(result.messageIds, [1, 2]);
    assert.equal(result.mediaGroupId, "mg-22");
  });

  it("three images → sendMediaGroup", async () => {
    const client = new TelegramBotClient({
      botToken: "123:ABC",
      channelId: "-1001",
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        assert.equal(body.media.length, 3);
        assert.equal(body.media[0].caption, "cap");
        assert.equal(body.media[1].caption, undefined);
        assert.equal(body.media[2].caption, undefined);
        return new Response(
          JSON.stringify({
            ok: true,
            result: [
              { message_id: 1, media_group_id: "g", chat: { id: -1001 } },
              { message_id: 2, media_group_id: "g", chat: { id: -1001 } },
              { message_id: 3, media_group_id: "g", chat: { id: -1001 } },
            ],
          }),
          { status: 200 },
        );
      },
    });

    const result = await client.sendMediaGroup({
      imageUrls: [
        "https://example.com/1.jpg",
        "https://example.com/2.jpg",
        "https://example.com/3.jpg",
      ],
      caption: "cap",
    });
    assert.deepEqual(result.messageIds, [1, 2, 3]);
  });

  it("ten images → sendMediaGroup", async () => {
    const urls = Array.from(
      { length: 10 },
      (_, i) => `https://example.com/${i}.jpg`,
    );
    const client = new TelegramBotClient({
      botToken: "123:ABC",
      channelId: "-1001",
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        assert.equal(body.media.length, 10);
        return new Response(
          JSON.stringify({
            ok: true,
            result: urls.map((_, i) => ({
              message_id: i + 1,
              media_group_id: "g10",
              chat: { id: -1001 },
            })),
          }),
          { status: 200 },
        );
      },
    });

    const result = await client.sendMediaGroup({
      imageUrls: urls,
      caption: "ten",
    });
    assert.equal(result.messageIds?.length, 10);
  });

  it("missing bot token errors", async () => {
    const client = new TelegramBotClient({
      botToken: "",
      channelId: "-100",
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    await assert.rejects(
      () =>
        client.sendPhotoWithCaption({
          imageUrl: "https://example.com/a.jpg",
          caption: "hi",
        }),
      (err: unknown) =>
        err instanceof TelegramError && err.code === "missing_bot_token",
    );
  });

  it("missing channel id errors", async () => {
    const client = new TelegramBotClient({
      botToken: "123:ABC",
      channelId: "  ",
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    await assert.rejects(
      () =>
        client.sendPhotoWithCaption({
          imageUrl: "https://example.com/a.jpg",
          caption: "hi",
        }),
      (err: unknown) =>
        err instanceof TelegramError && err.code === "missing_channel_id",
    );
  });

  it("Telegram API failure surfaces as TelegramError", async () => {
    const client = new TelegramBotClient({
      botToken: "123:ABC",
      channelId: "-100",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: false,
            description: "Bad Request: failed to get HTTP URL content",
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
    });
    await assert.rejects(
      () =>
        client.sendPhotoWithCaption({
          imageUrl: "https://img.ltwebstatic.com/blocked.jpg",
          caption: "hi",
        }),
      (err: unknown) =>
        err instanceof TelegramError && err.code === "image_url_rejected",
    );
  });

  it("media group Telegram API failure", async () => {
    const client = new TelegramBotClient({
      botToken: "123:ABC",
      channelId: "-100",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: false,
            description: "Bad Request: failed to get HTTP URL content",
          }),
          { status: 400 },
        ),
    });
    await assert.rejects(
      () =>
        client.sendMediaGroup({
          imageUrls: [
            "https://img.ltwebstatic.com/a.jpg",
            "https://img.ltwebstatic.com/b.jpg",
          ],
          caption: "hi",
        }),
      (err: unknown) =>
        err instanceof TelegramError && err.code === "image_url_rejected",
    );
  });

  it("does not expose bot token in errors", async () => {
    const client = new TelegramBotClient({
      botToken: "999999999:SECRET_TOKEN_VALUE",
      channelId: "-100",
      fetchImpl: async () => {
        throw new Error("network bot999999999:SECRET_TOKEN_VALUE fail");
      },
    });
    try {
      await client.sendPhotoWithCaption({
        imageUrl: "https://example.com/a.jpg",
        caption: "hi",
      });
      assert.fail("expected throw");
    } catch (err) {
      assert.ok(err instanceof TelegramError);
      assert.equal(err.message.includes("SECRET_TOKEN_VALUE"), false);
    }
  });
});

describe("publish routing helpers", () => {
  it("one selected image routes to sendPhoto", async () => {
    const client = new MockTelegramClient();
    const images = selectTelegramImages({
      images: ["https://example.com/a.jpg"],
    });
    assert.equal(images.length, 1);
    await client.sendPhotoWithCaption({
      imageUrl: images[0],
      caption: "c",
    });
    assert.equal(client.photoCalls, 1);
    assert.equal(client.mediaGroupCalls, 0);
  });

  it("eleven images selects ten then routes to sendMediaGroup", async () => {
    const client = new MockTelegramClient();
    const images = selectTelegramImages({
      images: Array.from(
        { length: 11 },
        (_, i) => `https://example.com/${i}.jpg`,
      ),
    });
    assert.equal(images.length, 10);
    await client.sendMediaGroup({ imageUrls: images, caption: "c" });
    assert.equal(client.mediaGroupCalls, 1);
    assert.equal(client.photoCalls, 0);
  });
});

describe("server-side approval gates (conceptual)", () => {
  it("pending product request is not approved", () => {
    const parsed = telegramPublishRequestSchema.parse({
      product: {
        id: "1",
        name: "Dress",
        primaryImage: "https://example.com/a.jpg",
        images: [],
        sizes: [],
        colors: [],
      },
      approvalStatus: "pending",
      caption: "hi",
    });
    assert.equal(parsed.approvalStatus === "approved", false);
  });

  it("rejected product request is not approved", () => {
    const parsed = telegramPublishRequestSchema.parse({
      product: {
        id: "1",
        name: "Dress",
        primaryImage: "https://example.com/a.jpg",
        images: [],
        sizes: [],
        colors: [],
      },
      approvalStatus: "rejected",
      caption: "hi",
    });
    assert.equal(parsed.approvalStatus === "approved", false);
  });
});
