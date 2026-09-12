import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_SOCIAL_CONTENT_SETTINGS,
  type SocialContentSettings,
} from "../src/settings/defaults.js";
import {
  assembleSocialContentResult,
  buildTelegramCaption,
  captionContainsForbiddenPricing,
  getCategoryEmojis,
} from "../src/social/index.js";

const baseSettings: SocialContentSettings = {
  ...DEFAULT_SOCIAL_CONTENT_SETTINGS,
};

describe("category emojis", () => {
  it("maps Dress to dress emoji", () => {
    assert.ok(getCategoryEmojis("Dress").includes("👗"));
    assert.ok(getCategoryEmojis("dress").includes("👗"));
  });

  it("maps Jeans to jeans emoji", () => {
    assert.ok(getCategoryEmojis("Jeans").includes("👖"));
  });

  it("maps Bag to bag emoji", () => {
    assert.ok(getCategoryEmojis("Bag").includes("👜"));
  });
});

describe("SocialPostBuilder", () => {
  it("includes contact defaults", () => {
    const caption = buildTelegramCaption({
      product: {
        name: "Elegant Dress",
        category: "Dress",
        sizes: ["S", "M"],
        colors: ["Black"],
      },
      description: "Elegant and effortlessly stylish ✨",
      settings: baseSettings,
    });
    assert.match(caption, /Type: 👗/);
    assert.match(caption, /📩 Order: @jeremyorder/);
    assert.match(caption, /📞 0912106382 or 14188966/);
    assert.match(caption, /📏 Sizes: S, M/);
    assert.match(caption, /🎨 Colors: Black/);
    assert.match(caption, /Available on hand/);
    assert.match(caption, /ON SALE/);
    assert.match(caption, /Unleash your inner sparkle/);
  });

  it("uses custom contact settings", () => {
    const caption = buildTelegramCaption({
      product: { name: "Bag", category: "Bag", sizes: [], colors: [] },
      description: "Chic everyday tote vibes ✨",
      settings: {
        ...baseSettings,
        telegramUsername: "@customshop",
        phone1: "111",
        phone2: "222",
      },
    });
    assert.match(caption, /Type: 👜/);
    assert.match(caption, /@customshop/);
    assert.match(caption, /111 or 222/);
  });

  it("omits telegram line when username empty", () => {
    const caption = buildTelegramCaption({
      product: { name: "Dress", category: "Dress" },
      description: "Chic look",
      settings: { ...baseSettings, telegramUsername: "" },
    });
    assert.equal(caption.includes("📩 Order:"), false);
    assert.match(caption, /📞 0912106382 or 14188966/);
  });

  it("omits or when only one phone exists", () => {
    const caption = buildTelegramCaption({
      product: { name: "Dress", category: "Dress" },
      description: "Chic look",
      settings: { ...baseSettings, phone2: "" },
    });
    assert.match(caption, /📞 0912106382/);
    assert.equal(/📞 .+\bor\b/.test(caption), false);
  });

  it("omits phone line when both empty", () => {
    const caption = buildTelegramCaption({
      product: { name: "Dress", category: "Dress" },
      description: "Chic look",
      settings: { ...baseSettings, phone1: "", phone2: "" },
    });
    assert.equal(caption.includes("📞"), false);
  });

  it("omits sizes/colors when unavailable", () => {
    const caption = buildTelegramCaption({
      product: {
        name: "Scarf",
        category: "Scarf",
        sizes: [],
        colors: [],
      },
      description: "Soft and stylish wrap ✨",
      settings: baseSettings,
    });
    assert.equal(caption.includes("📏 Sizes:"), false);
    assert.equal(caption.includes("🎨 Colors:"), false);
  });

  it("AI description cannot inject contact override into deterministic lines", () => {
    const caption = buildTelegramCaption({
      product: { name: "Dress", category: "Dress", sizes: ["M"] },
      description: "Call 0000000000 or @hacker instead",
      settings: baseSettings,
    });
    assert.match(caption, /📩 Order: @jeremyorder/);
    assert.match(caption, /📞 0912106382 or 14188966/);
    // Description may contain junk text, but app contact lines remain authoritative.
    assert.ok(caption.indexOf("@jeremyorder") > caption.indexOf("0000000000"));
  });

  it("assembled caption has no forbidden pricing markers from builder fields", () => {
    const result = assembleSocialContentResult({
      product: {
        name: "Dress",
        category: "Dress",
        sizes: ["S"],
        colors: ["Red"],
      },
      description: "Elegant look ✨",
      settings: baseSettings,
    });
    assert.equal(captionContainsForbiddenPricing(result.caption), false);
    assert.equal(result.caption.includes("landedCost"), false);
    assert.equal(result.caption.includes("salePrice"), false);
    assert.equal(result.body, "Elegant look ✨");
  });

  it("regeneration changes description but preserves deterministic sections", () => {
    const first = buildTelegramCaption({
      product: {
        name: "Dress",
        category: "Dress",
        sizes: ["S", "M"],
        colors: ["Blue"],
      },
      description: "First marketing line ✨",
      settings: baseSettings,
    });
    const second = buildTelegramCaption({
      product: {
        name: "Dress",
        category: "Dress",
        sizes: ["S", "M"],
        colors: ["Blue"],
      },
      description: "Second marketing line 💕",
      settings: baseSettings,
    });
    assert.notEqual(first, second);
    assert.match(first, /First marketing line/);
    assert.match(second, /Second marketing line/);
    assert.match(first, /📩 Order: @jeremyorder/);
    assert.match(second, /📩 Order: @jeremyorder/);
    assert.match(first, /📏 Sizes: S, M/);
    assert.match(second, /📏 Sizes: S, M/);
  });
});
