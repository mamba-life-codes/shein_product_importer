import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aggregateSocialAttributes } from "../src/attributes/aggregateSocialAttributes.js";
import { normalizeColorAttribute } from "../src/attributes/normalizeColorAttribute.js";
import { normalizeSizeAttribute } from "../src/attributes/normalizeSizeAttribute.js";
import { SheinProductParser } from "../src/shein/SheinProductParser.js";
import type { SheinVariant } from "../src/types/Product.js";

function variant(
  attributes: string[],
  extras: Partial<SheinVariant> = {},
): SheinVariant {
  return {
    sku: extras.sku ?? null,
    attributes,
    originalPrice: extras.originalPrice ?? null,
    salePrice: extras.salePrice ?? null,
    currency: extras.currency ?? null,
    stock: extras.stock ?? true,
  };
}

describe("social attribute aggregation", () => {
  it("classifies Blue / S", () => {
    const social = aggregateSocialAttributes([variant(["Blue", "S"])]);
    assert.deepEqual(social.sizes, ["S"]);
    assert.deepEqual(social.colors, ["Blue"]);
  });

  it("aggregates Blue / S + Blue / M", () => {
    const social = aggregateSocialAttributes([
      variant(["Blue", "S"]),
      variant(["Blue", "M"]),
    ]);
    assert.deepEqual(social.sizes, ["S", "M"]);
    assert.deepEqual(social.colors, ["Blue"]);
  });

  it("aggregates Blue / S + Red / M", () => {
    const social = aggregateSocialAttributes([
      variant(["Blue", "S"]),
      variant(["Red", "M"]),
    ]);
    assert.deepEqual(social.sizes, ["S", "M"]);
    assert.deepEqual(social.colors, ["Blue", "Red"]);
  });

  it("classifies Pink / one-size", () => {
    const social = aggregateSocialAttributes([variant(["Pink", "one-size"])]);
    assert.deepEqual(social.sizes, ["One Size"]);
    assert.deepEqual(social.colors, ["Pink"]);
  });

  it("classifies Multicolor / Pink / one-size", () => {
    const social = aggregateSocialAttributes([
      variant(["Multicolor", "Pink", "one-size"]),
    ]);
    assert.deepEqual(social.sizes, ["One Size"]);
    assert.deepEqual(social.colors, ["Multicolor", "Pink"]);
  });

  it("returns empty sizes when none are recognizable", () => {
    const social = aggregateSocialAttributes([
      variant(["Pliers Set", "Black"]),
    ]);
    assert.deepEqual(social.sizes, []);
    assert.deepEqual(social.colors, ["Black"]);
  });

  it("returns empty colors when none are recognizable", () => {
    const social = aggregateSocialAttributes([
      variant(["Jewelry Box", "Dairy Cow"]),
    ]);
    assert.deepEqual(social.sizes, []);
    assert.deepEqual(social.colors, []);
  });

  it("deduplicates duplicate variant attributes", () => {
    const social = aggregateSocialAttributes([
      variant(["White", "S"]),
      variant(["White", "S"]),
      variant(["White", "M"]),
    ]);
    assert.deepEqual(social.sizes, ["S", "M"]);
    assert.deepEqual(social.colors, ["White"]);
  });

  it("aggregates mixed available/unavailable variants on a product", () => {
    const parser = new SheinProductParser();
    const result = parser.parse(
      {
        info: {
          normalProducts: [
            {
              goods_id: "90",
              goods_name: "Top",
              sku_code: "A",
              goodsAttr: "Black / S",
              stock: "2",
            },
          ],
          unavailable: [
            {
              goods_id: "90",
              goods_name: "Top",
              sku_code: "B",
              goodsAttr: "Black / M",
              stock: "0",
            },
          ],
        },
      },
      "https://example.test/share",
    );

    assert.equal(result.totalProducts, 1);
    assert.deepEqual(result.products[0]?.sizes, ["S", "M"]);
    assert.deepEqual(result.products[0]?.colors, ["Black"]);
    assert.equal(result.products[0]?.variants.length, 2);
    assert.ok(
      result.products[0]?.variants.every((v) =>
        Array.isArray(v.attributes),
      ),
    );
  });

  it("does not treat color-containing product labels as colors", () => {
    assert.equal(
      normalizeColorAttribute("Cowboy Hat Ring Box-red"),
      null,
    );
    assert.equal(normalizeColorAttribute("Little Red Flower"), null);
    assert.equal(normalizeColorAttribute("2pcs-white"), null);
    assert.equal(normalizeColorAttribute("10PCS Pink"), null);
    assert.equal(normalizeColorAttribute("Beige (single)"), null);

    const social = aggregateSocialAttributes([
      variant(["Multicolor", "Cowboy Hat Ring Box-red"]),
    ]);
    assert.deepEqual(social.colors, ["Multicolor"]);
    assert.deepEqual(social.sizes, []);
  });

  it("normalizes size casing without inventing sizes", () => {
    assert.equal(normalizeSizeAttribute("s"), "S");
    assert.equal(normalizeSizeAttribute("one-size"), "One Size");
    assert.equal(normalizeSizeAttribute("One Size Fits All"), "One Size");
    assert.equal(normalizeSizeAttribute("13Y"), "13Y");
    assert.equal(normalizeSizeAttribute("1PC"), null);
    assert.equal(normalizeSizeAttribute("Pliers Set"), null);
  });
});
