import type { ProductCategory } from "../pricing/categories.js";

/** One cart-share line item / SKU under a goods_id. */
export type SheinVariant = {
  sku: string | null;
  attributes: string[];
  originalPrice: number | null;
  salePrice: number | null;
  currency: string | null;
  stock: boolean | null;
};

export type SheinProduct = {
  id: string;
  sku: string | null;
  name: string;
  /** SHEIN list/original price when present. */
  originalPrice: number | null;
  /** SHEIN sale price — this is the sourcePrice for landed-cost calculation. */
  salePrice: number | null;
  currency: string | null;
  attributes: string[];
  primaryImage: string | null;
  /** Up to 4 selected usable image URLs (may be fewer). */
  images: string[];
  stock: boolean | null;
  /**
   * @deprecated Prefer finalCategory. Kept mirrored for older callers.
   */
  category: ProductCategory | null;
  /** AI-suggested category id — never used alone for pricing/approval. */
  aiCategory: ProductCategory | null;
  /** AI confidence 0–1. */
  aiConfidence: number | null;
  /** Short AI reason string. */
  aiReason: string | null;
  /** Human-accepted business category id used for pricing & approval. */
  finalCategory: ProductCategory | null;
  /**
   * Internal landed cost = (sourcePrice × shipmentMultiplier) + categoryFee.
   * NOT the customer-facing selling price.
   */
  landedCost: number | null;
  /**
   * @deprecated Prefer landedCost. Mirrored for older callers.
   */
  calculatedPrice: number | null;
  /** Customer-facing selling price — not implemented in V0.6. */
  sellingPrice: number | null;
  source: "shein";
  /**
   * All distinct variants (by sku_code, else attributes) under this goods_id.
   * Product-level sku/attributes/prices remain the representative row for
   * backwards compatibility.
   */
  variants: SheinVariant[];
  /** Confidently identified size tokens aggregated from all variants. */
  sizes: string[];
  /** Confidently identified color tokens aggregated from all variants. */
  colors: string[];
};

export type ExtractionResult = {
  source: "shein";
  sourceUrl: string;
  extractedAt: string;
  totalProducts: number;
  availableProducts: number;
  unavailableProducts: number;
  products: SheinProduct[];
};

/** Raw JSON body returned by POST /bff-api/order/cart/share/landing */
export type CartShareRawResponse = {
  code?: string | number;
  msg?: string;
  info?: unknown;
};
