import { randomUUID } from "node:crypto";
import { resolveMarketingTitle } from "../products/MarketingTitle.js";
import { TIKTOK_FORMATS, type TikTokFormatId } from "./formats.js";
import type {
  TikTokCreativeConcept,
  TikTokProductRef,
  TikTokSlide,
} from "./types.js";

function productImage(product: TikTokProductRef): string | null {
  if (product.primaryImage?.trim()) {
    return product.primaryImage.trim();
  }
  const first = product.images.find((u) => typeof u === "string" && u.trim());
  return first?.trim() ?? null;
}

function marketingTitleFor(
  product: TikTokProductRef,
  aiTitles?: Record<string, string> | null,
): string {
  return resolveMarketingTitle(product, aiTitles?.[product.id] ?? null);
}

function slide(
  partial: Omit<TikTokSlide, "id" | "imageUrl"> & { id?: string },
): TikTokSlide {
  return {
    id: partial.id ?? randomUUID(),
    imageUrl: null,
    headline: partial.headline,
    subheadline: partial.subheadline,
    productId: partial.productId ?? null,
    role: partial.role,
    label: partial.label ?? null,
    productImageUrl: partial.productImageUrl ?? null,
  };
}

/**
 * Deterministic slide plan from format + concept + products.
 * Never renders raw SHEIN product.name — uses marketing titles only.
 */
export function buildTikTokSlides(input: {
  format: TikTokFormatId;
  concept: Pick<TikTokCreativeConcept, "hook" | "description" | "cta">;
  products: TikTokProductRef[];
  /** Optional AI-suggested titles keyed by product id (sanitized before use). */
  marketingTitlesByProductId?: Record<string, string> | null;
}): TikTokSlide[] {
  const { format, concept, products } = input;
  const titles = input.marketingTitlesByProductId ?? null;
  const config = TIKTOK_FORMATS[format];
  const slides: TikTokSlide[] = [];

  slides.push(
    slide({
      role: "hook",
      headline: concept.hook,
      subheadline: concept.description,
    }),
  );

  if (format === "this_or_that" && products.length >= 2) {
    const labels = ["A", "B"];
    products.slice(0, 2).forEach((product, index) => {
      slides.push(
        slide({
          role: "product",
          headline: labels[index],
          subheadline: marketingTitleFor(product, titles),
          label: labels[index],
          productId: product.id,
          productImageUrl: productImage(product),
        }),
      );
    });
  } else if (format === "top_3") {
    products.slice(0, 3).forEach((product, index) => {
      slides.push(
        slide({
          role: "product",
          headline: `#${index + 1}`,
          subheadline: marketingTitleFor(product, titles),
          label: `#${index + 1}`,
          productId: product.id,
          productImageUrl: productImage(product),
        }),
      );
    });
  } else if (
    format === "pick_your_favorite" ||
    format === "color_battle" ||
    format === "style_combo" ||
    format === "new_arrivals"
  ) {
    products.slice(0, config.maxProducts).forEach((product, index) => {
      slides.push(
        slide({
          role: "product",
          headline: marketingTitleFor(product, titles),
          subheadline: product.colors.join(" · ") || config.displayName,
          label: String(index + 1),
          productId: product.id,
          productImageUrl: productImage(product),
        }),
      );
    });
  } else {
    // would_you_wear_it / single_product_showcase
    const product = products[0];
    if (product) {
      slides.push(
        slide({
          role: "product",
          headline: marketingTitleFor(product, titles),
          subheadline: concept.description,
          productId: product.id,
          productImageUrl: productImage(product),
        }),
      );
    }
  }

  slides.push(
    slide({
      role: "cta",
      headline: concept.cta,
      subheadline: config.displayName,
    }),
  );

  return slides;
}
