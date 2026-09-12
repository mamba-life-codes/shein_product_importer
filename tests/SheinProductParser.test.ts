import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  SheinParseError,
  SheinProductParser,
  parseOriginalPrice,
  parseRawProduct,
  parseSalePrice,
} from "../src/shein/SheinProductParser.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const samplePath = path.join(
  __dirname,
  "fixtures",
  "cart-share-response.sample.json",
);
const fullPath = path.join(
  __dirname,
  "fixtures",
  "cart-share-response.full.json",
);

function loadJson(filePath: string): unknown {
  return JSON.parse(readFileSync(filePath, "utf8")) as unknown;
}

describe("SheinProductParser", () => {
  const parser = new SheinProductParser();

  it("parses normal products from the captured sample fixture", () => {
    const raw = loadJson(samplePath) as Parameters<SheinProductParser["parse"]>[0];
    const result = parser.parse(raw, "https://example.test/share");

    assert.equal(result.source, "shein");
    assert.ok(result.availableProducts >= 1);
    assert.ok(result.products[0]?.id);
    assert.ok(result.products[0]?.name);
    assert.equal(result.products[0]?.source, "shein");
    assert.equal(result.products[0]?.category, null);
  });

  it("parses original and sale prices", () => {
    const raw = {
      goods_id: "1",
      goods_name: "Dress",
      retailPrice: { amount: "25.99" },
      salePrice: { amount: "19.99" },
      priceData: {
        originalPrice: { price: { amount: "30.00" } },
      },
    };
    assert.equal(parseOriginalPrice(raw), 25.99);
    assert.equal(parseSalePrice(raw), 19.99);
  });

  it("falls back to priceData.originalPrice.price.amount", () => {
    const raw = {
      goods_id: "1",
      goods_name: "Dress",
      priceData: {
        originalPrice: { price: { amount: "30.00" } },
      },
    };
    assert.equal(parseOriginalPrice(raw), 30);
  });

  it("returns null for missing prices without guessing", () => {
    const raw = {
      goods_id: "1",
      goods_name: "Dress",
    };
    const product = parseRawProduct(raw, "available");
    assert.ok(product);
    assert.equal(product.originalPrice, null);
    assert.equal(product.salePrice, null);
  });

  it("handles missing image and attributes", () => {
    const product = parseRawProduct(
      {
        goods_id: "99",
        goods_name: "Plain Item",
      },
      "available",
    );
    assert.ok(product);
    assert.equal(product.primaryImage, null);
    assert.deepEqual(product.attributes, []);
  });

  it("splits goodsAttr into attributes without classifying sizes", () => {
    const product = parseRawProduct(
      {
        goods_id: "99",
        goods_name: "Plain Item",
        goodsAttr: "Multicolor / Pink / one-size",
        goods_img: "//img.example.com/a.jpg",
      },
      "available",
    );
    assert.ok(product);
    assert.deepEqual(product.attributes, ["Multicolor", "Pink", "one-size"]);
    assert.equal(product.primaryImage, "https://img.example.com/a.jpg");
  });

  it("deduplicates products by goods_id", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "111",
              goods_name: "First",
              sku_code: "A",
              retailPrice: { amount: "10" },
              salePrice: { amount: "8" },
              stock: "5",
            },
            {
              goods_id: "111",
              goods_name: "First Duplicate",
              sku_code: "B",
              retailPrice: { amount: "10" },
              salePrice: { amount: "8" },
              stock: "5",
            },
          ],
          unavailable: [],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.equal(result.products[0]?.name, "First");
    assert.equal(result.products[0]?.variants.length, 2);
    assert.deepEqual(
      result.products[0]?.variants.map((v) => v.sku),
      ["A", "B"],
    );
  });

  it("keeps a single-variant product with one variants entry", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "1",
              goods_name: "Solo",
              sku_code: "ONLY",
              goodsAttr: "Black / M",
              stock: "3",
            },
          ],
          unavailable: [],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.equal(result.products[0]?.variants.length, 1);
    assert.equal(result.products[0]?.variants[0]?.sku, "ONLY");
    assert.deepEqual(result.products[0]?.variants[0]?.attributes, [
      "Black",
      "M",
    ]);
  });

  it("deduplicates identical SKU rows under one variant", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "5",
              goods_name: "Dup SKU",
              sku_code: "SAME",
              goodsAttr: "Red / S",
              stock: "1",
            },
            {
              goods_id: "5",
              goods_name: "Dup SKU",
              sku_code: "SAME",
              goodsAttr: "Red / S",
              stock: "1",
            },
          ],
          unavailable: [],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.equal(result.products[0]?.variants.length, 1);
    assert.equal(result.products[0]?.variants[0]?.sku, "SAME");
  });

  it("preserves different attributes with the same goods_id", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "7",
              goods_name: "Dress",
              sku_code: "S1",
              goodsAttr: "White / S",
              stock: "2",
            },
            {
              goods_id: "7",
              goods_name: "Dress",
              sku_code: "S2",
              goodsAttr: "White / M",
              stock: "2",
            },
          ],
          unavailable: [],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.equal(result.products[0]?.attributes.join(" / "), "White / S");
    assert.deepEqual(
      result.products[0]?.variants.map((v) => v.attributes.join(" / ")),
      ["White / S", "White / M"],
    );
  });

  it("supports missing SKU by falling back to attributes", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "8",
              goods_name: "No Sku",
              goodsAttr: "Blue / L",
              stock: "1",
            },
            {
              goods_id: "8",
              goods_name: "No Sku",
              goodsAttr: "Blue / XL",
              stock: "1",
            },
          ],
          unavailable: [],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.equal(result.products[0]?.variants.length, 2);
    assert.ok(result.products[0]?.variants.every((v) => v.sku === null));
    assert.deepEqual(
      result.products[0]?.variants.map((v) => v.attributes.join(" / ")),
      ["Blue / L", "Blue / XL"],
    );
  });

  it("retains different variant prices under one product", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "10",
              goods_name: "Priced",
              sku_code: "P1",
              retailPrice: { amount: "20" },
              salePrice: { amount: "20" },
              stock: "1",
            },
            {
              goods_id: "10",
              goods_name: "Priced",
              sku_code: "P2",
              retailPrice: { amount: "22" },
              salePrice: { amount: "15" },
              stock: "1",
            },
          ],
          unavailable: [],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.equal(result.products[0]?.originalPrice, 20);
    assert.equal(result.products[0]?.salePrice, 20);
    assert.equal(result.products[0]?.variants.length, 2);
    const bySku = Object.fromEntries(
      result.products[0]!.variants.map((v) => [v.sku, v]),
    );
    assert.equal(bySku.P1?.salePrice, 20);
    assert.equal(bySku.P2?.salePrice, 15);
    assert.equal(bySku.P2?.originalPrice, 22);
  });

  it("preserves availability differences across variants", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "12",
              goods_name: "Mixed",
              sku_code: "IN",
              goodsAttr: "Black / S",
              stock: "4",
            },
          ],
          unavailable: [
            {
              goods_id: "12",
              goods_name: "Mixed",
              sku_code: "OUT",
              goodsAttr: "Black / M",
              stock: "0",
            },
          ],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.equal(result.availableProducts, 1);
    assert.equal(result.products[0]?.stock, true);
    assert.equal(result.products[0]?.variants.length, 2);
    const bySku = Object.fromEntries(
      result.products[0]!.variants.map((v) => [v.sku, v]),
    );
    assert.equal(bySku.IN?.stock, true);
    assert.equal(bySku.OUT?.stock, false);
  });

  it("distinguishes unavailable products and sets stock false", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "1",
              goods_name: "Available",
              stock: "3",
            },
          ],
          unavailable: [
            {
              goods_id: "2",
              goods_name: "Gone",
              stock: "0",
            },
          ],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.availableProducts, 1);
    assert.equal(result.unavailableProducts, 1);
    assert.equal(result.totalProducts, 2);
    const gone = result.products.find((p) => p.id === "2");
    assert.equal(gone?.stock, false);
  });

  it("prefers available over unavailable on duplicate id", () => {
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "9",
              goods_name: "In Stock Copy",
              stock: "2",
            },
          ],
          unavailable: [
            {
              goods_id: "9",
              goods_name: "Unavailable Copy",
              stock: "0",
            },
          ],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.equal(result.availableProducts, 1);
    assert.equal(result.unavailableProducts, 0);
    assert.equal(result.products[0]?.name, "In Stock Copy");
    assert.equal(result.products[0]?.stock, true);
  });

  it("throws on malformed response missing info.normalProducts", () => {
    assert.throws(
      () => parser.parse({ info: {} }, "https://example.test/share"),
      (error: unknown) =>
        error instanceof SheinParseError &&
        error.code === "missing_normal_products",
    );
  });

  it("throws on malformed normalProducts type", () => {
    assert.throws(
      () =>
        parser.parse(
          { info: { normalProducts: "nope" } },
          "https://example.test/share",
        ),
      (error: unknown) =>
        error instanceof SheinParseError &&
        error.code === "malformed_normal_products",
    );
  });

  it("parses the full captured fixture when present", () => {
    const raw = loadJson(fullPath) as Parameters<SheinProductParser["parse"]>[0];
    const result = parser.parse(raw, "https://onelink.shein.com/example");
    assert.ok(result.totalProducts > 50);
    assert.ok(result.availableProducts > 0);
    assert.ok(result.products.every((p) => p.source === "shein"));
    assert.ok(result.products.every((p) => p.category === null));
    assert.ok(result.products.every((p) => Array.isArray(p.variants) && p.variants.length >= 1));
    assert.ok(result.products.every((p) => Array.isArray(p.sizes) && Array.isArray(p.colors)));
    // currency must remain null unless an explicit code exists
    assert.ok(result.products.every((p) => p.currency === null || /^[A-Z]{3}$/.test(p.currency)));

    const multi = result.products.filter((p) => p.variants.length > 1);
    assert.ok(multi.length >= 1);
  });
});
