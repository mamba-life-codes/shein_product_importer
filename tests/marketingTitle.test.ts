import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFallbackMarketingTitle,
  MARKETING_TITLE_MAX_CHARS,
  resolveMarketingTitle,
  sanitizeMarketingTitle,
} from "../src/products/MarketingTitle.js";
import { buildSlideHtml, buildTikTokSlides } from "../src/tiktok/index.js";
import { DEFAULT_TIKTOK_BRAND_SETTINGS } from "../src/settings/TikTokBrandSettingsService.js";

describe("MarketingTitle generator", () => {
  it("strips RAFFERIZA into a short marketing title", () => {
    const raw =
      "RAFFERIZA Women's Elegant Denim Mini Dress Summer Casual Long Sleeve";
    const title = resolveMarketingTitle({
      name: raw,
      category: "Dress",
      attributes: ["Elegant", "Denim", "Mini", "Long Sleeve"],
    });
    assert.doesNotMatch(title, /RAFFERIZA/i);
    assert.doesNotMatch(title, /SHEIN/i);
    assert.ok(title.length <= MARKETING_TITLE_MAX_CHARS);
    assert.match(title, /Dress/i);
    assert.match(title, /Elegant|Denim|Mini|Long-Sleeve|Long Sleeve/i);
  });

  it("strips FIRERIE retailer prefix", () => {
    const title = resolveMarketingTitle({
      name: "FIRERIE Women's Casual Pink Dress",
      category: "Dress",
      colors: ["Pink"],
      attributes: ["Casual", "Pink"],
    });
    assert.doesNotMatch(title, /FIRERIE/i);
    assert.ok(title.length <= MARKETING_TITLE_MAX_CHARS);
    assert.match(title, /Pink|Casual|Dress/i);
  });

  it("shortens long SEO titles to <=45 chars", () => {
    const title = resolveMarketingTitle({
      name: "Women's Elegant Solid Color Long Sleeve Bodycon Mini Dress Summer Casual Party Wear Vintage Y2K Fashion",
      category: "Dress",
      attributes: ["Elegant", "Long Sleeve", "Bodycon", "Mini"],
    });
    assert.ok(title.length <= MARKETING_TITLE_MAX_CHARS);
    assert.doesNotMatch(title, /Party Wear|Solid Color|Fashion/i);
    assert.match(title, /Dress/i);
  });

  it("preserves an already-good short title", () => {
    const title = resolveMarketingTitle({
      name: "Elegant Pink Denim Dress",
      category: "Dress",
      colors: ["Pink"],
      attributes: ["Elegant", "Pink", "Denim"],
    });
    assert.equal(title, "Elegant Pink Denim Dress");
  });

  it("builds structured fallback when AI title is empty/invalid", () => {
    const title = resolveMarketingTitle(
      {
        name: "RAFFERIZA Women's Elegant Denim Mini Dress Summer Casual",
        category: "Dress",
        attributes: ["Elegant", "Denim", "Mini"],
      },
      "   ",
    );
    assert.doesNotMatch(title, /RAFFERIZA/i);
    assert.equal(title, buildFallbackMarketingTitle({
      name: "RAFFERIZA Women's Elegant Denim Mini Dress Summer Casual",
      category: "Dress",
      attributes: ["Elegant", "Denim", "Mini"],
    }));
    assert.match(title, /Elegant/i);
    assert.match(title, /Denim/i);
    assert.match(title, /Dress/i);
    assert.ok(title.length <= MARKETING_TITLE_MAX_CHARS);
  });

  it("sanitizeMarketingTitle never returns retailer or SHEIN", () => {
    const cleaned = sanitizeMarketingTitle(
      "RAFFERIZA SHEIN Elegant Denim Mini Dress",
      {
        name: "RAFFERIZA Women's Elegant Denim Mini Dress",
      },
    );
    assert.doesNotMatch(cleaned, /RAFFERIZA/i);
    assert.doesNotMatch(cleaned, /SHEIN/i);
    assert.ok(cleaned.length <= MARKETING_TITLE_MAX_CHARS);
  });

  it("does not put every size into the title", () => {
    const title = resolveMarketingTitle({
      name: "Elegant Blue Denim Dress",
      category: "Dress",
      sizes: ["S", "M", "L", "XL"],
      colors: ["Blue"],
      attributes: ["Elegant", "Denim"],
    });
    assert.doesNotMatch(title, /\bS\b.*\bM\b.*\bL\b/i);
    assert.doesNotMatch(title, /\bXL\b/);
  });
});

describe("TikTok renderer never leaks raw SHEIN product.name", () => {
  it("uses marketing title, not RAFFERIZA raw name, on slides and HTML", () => {
    const product = {
      id: "p1",
      name: "RAFFERIZA Women's Elegant Denim Mini Dress",
      category: "Dress",
      sizes: ["S", "M", "L"],
      colors: ["Blue"],
      primaryImage: "https://cdn.example/dress.jpg",
      images: ["https://cdn.example/dress.jpg"],
    };
    const slides = buildTikTokSlides({
      format: "single_product_showcase",
      concept: {
        hook: "Would you wear it?",
        description: "Soft denim energy",
        cta: "Comment YES",
      },
      products: [product],
      marketingTitlesByProductId: {
        p1: "Elegant Denim Mini Dress",
      },
    });

    const productSlide = slides.find((s) => s.role === "product");
    assert.ok(productSlide);
    const textBlob = [productSlide!.headline, productSlide!.subheadline].join(
      " ",
    );
    assert.match(textBlob, /Elegant Denim Mini Dress/);
    assert.doesNotMatch(textBlob, /RAFFERIZA/i);
    assert.doesNotMatch(textBlob, /Women's Elegant Denim Mini Dress/);

    const html = buildSlideHtml(productSlide!, DEFAULT_TIKTOK_BRAND_SETTINGS);
    assert.match(html, /Elegant Denim Mini Dress/);
    assert.doesNotMatch(html, /RAFFERIZA/i);
    assert.match(html, /Lee Eva/);
    assert.match(html, /object-fit:\s*contain/);
  });

  it("never falls back to raw name when AI title is missing", () => {
    const raw =
      "FIRERIE Women's Casual Pink Summer Dress Party Wear Fashion";
    const product = {
      id: "p2",
      name: raw,
      category: "Dress",
      sizes: ["M", "L"],
      colors: ["Pink"],
      primaryImage: "https://cdn.example/pink.jpg",
      images: ["https://cdn.example/pink.jpg"],
    };
    const slides = buildTikTokSlides({
      format: "would_you_wear_it",
      concept: {
        hook: "Thoughts?",
        description: "Pink mood",
        cta: "Save this",
      },
      products: [product],
    });
    const productSlide = slides.find((s) => s.role === "product");
    assert.ok(productSlide);
    assert.notEqual(productSlide!.headline, raw);
    assert.doesNotMatch(productSlide!.headline, /FIRERIE/i);
    assert.doesNotMatch(productSlide!.subheadline, /FIRERIE/i);
    assert.ok(productSlide!.headline.length <= MARKETING_TITLE_MAX_CHARS);
  });

  it("all formats use marketing titles on product slides", () => {
    const longName =
      "RAFFERIZA Women's Elegant Solid Color Long Sleeve Bodycon Mini Dress";
    const make = (id: string) => ({
      id,
      name: longName,
      category: "Dress",
      sizes: ["S"],
      colors: ["Black"],
      primaryImage: "https://cdn.example/x.jpg",
      images: ["https://cdn.example/x.jpg"],
    });
    const formats = [
      "this_or_that",
      "pick_your_favorite",
      "top_3",
      "would_you_wear_it",
      "color_battle",
      "new_arrivals",
      "single_product_showcase",
      "style_combo",
    ] as const;

    for (const format of formats) {
      const count =
        format === "this_or_that"
          ? 2
          : format === "top_3"
            ? 3
            : format === "new_arrivals"
              ? 4
              : format === "pick_your_favorite" ||
                  format === "color_battle" ||
                  format === "style_combo"
                ? 3
                : 1;
      const products = Array.from({ length: count }, (_, i) =>
        make(`p${i}`),
      );
      const slides = buildTikTokSlides({
        format,
        concept: {
          hook: "Hook",
          description: "Desc",
          cta: "CTA",
        },
        products,
      });
      for (const slide of slides.filter((s) => s.role === "product")) {
        const blob = `${slide.headline} ${slide.subheadline}`;
        assert.doesNotMatch(blob, /RAFFERIZA/i, `format ${format} leaked retailer`);
        assert.notEqual(slide.headline, longName);
        assert.notEqual(slide.subheadline, longName);
      }
    }
  });
});
