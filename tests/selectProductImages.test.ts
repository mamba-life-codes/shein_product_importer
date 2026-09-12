import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  imageDedupeKey,
  selectProductImages,
} from "../src/images/selectProductImages.js";
import type { ImageCandidate } from "../src/images/types.js";

function candidate(
  url: string,
  partial: Partial<ImageCandidate> = {},
): ImageCandidate {
  return {
    url,
    type: partial.type ?? "primary",
    width: partial.width ?? null,
    height: partial.height ?? null,
    order: partial.order ?? 1,
    sourceField: partial.sourceField ?? "test",
  };
}

describe("selectProductImages", () => {
  it("returns up to 4 images and preserves best SHEIN order", () => {
    const selected = selectProductImages([
      candidate("https://img.example.com/a.jpg", { order: 1, type: "gallery" }),
      candidate("https://img.example.com/b.jpg", { order: 2, type: "gallery" }),
      candidate("https://img.example.com/c.jpg", { order: 3, type: "gallery" }),
      candidate("https://img.example.com/d.jpg", { order: 4, type: "gallery" }),
      candidate("https://img.example.com/e.jpg", { order: 5, type: "gallery" }),
    ]);
    assert.deepEqual(selected, [
      "https://img.example.com/a.jpg",
      "https://img.example.com/b.jpg",
      "https://img.example.com/c.jpg",
      "https://img.example.com/d.jpg",
    ]);
  });

  it("deduplicates thumbnail and full URL variants", () => {
    const selected = selectProductImages([
      candidate(
        "https://img.ltwebstatic.com/v4/j/spmp/x/a_thumbnail_240x.avif",
        { order: 1, type: "thumbnail" },
      ),
      candidate("https://img.ltwebstatic.com/v4/j/spmp/x/a.jpg", {
        order: 2,
        type: "primary",
      }),
    ]);
    assert.equal(selected.length, 1);
    assert.match(selected[0] ?? "", /a\.jpg$/);
  });

  it("excludes CCC UI icons and videos", () => {
    const selected = selectProductImages([
      candidate("https://img.ltwebstatic.com/images3_ccc/2024/icon.png", {
        order: 1,
        type: "unknown",
      }),
      candidate("https://img.ltwebstatic.com/v4/j/spmp/x/product.jpg", {
        order: 2,
        type: "primary",
      }),
      candidate("https://img.ltwebstatic.com/v4/j/spmp/x/clip.mp4", {
        order: 3,
        type: "unknown",
      }),
    ]);
    assert.deepEqual(selected, [
      "https://img.ltwebstatic.com/v4/j/spmp/x/product.jpg",
    ]);
  });

  it("does not pad when fewer than 4 candidates exist", () => {
    const selected = selectProductImages([
      candidate("https://img.ltwebstatic.com/v4/j/spmp/x/only.jpg", {
        order: 1,
        type: "primary",
      }),
    ]);
    assert.equal(selected.length, 1);
  });

  it("imageDedupeKey strips observed CDN suffixes", () => {
    assert.equal(
      imageDedupeKey(
        "https://img.ltwebstatic.com/a/b_square_thumbnail_240x.avif",
      ),
      imageDedupeKey("https://img.ltwebstatic.com/a/b.jpg"),
    );
  });
});
