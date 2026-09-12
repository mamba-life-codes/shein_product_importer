import type {
  CartShareRawResponse,
  ExtractionResult,
  SheinProduct,
  SheinVariant,
} from "../types/Product.js";
import { aggregateSocialAttributes } from "../attributes/aggregateSocialAttributes.js";
import { extractCartShareImageCandidates } from "../images/extractCartShareImageCandidates.js";
import { selectProductImages } from "../images/selectProductImages.js";

export class SheinParseError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "SheinParseError";
    this.code = code;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function parseAmount(value: unknown): number | null {
  const text = asString(value);
  if (!text) {
    return null;
  }
  const normalized = text.replace(/,/g, "").replace(/[^\d.-]/g, "");
  if (!normalized || normalized === "-" || normalized === ".") {
    return null;
  }
  const amount = Number.parseFloat(normalized);
  return Number.isFinite(amount) ? amount : null;
}

function readNestedAmount(
  obj: Record<string, unknown>,
  path: string[],
): number | null {
  let current: unknown = obj;
  for (const key of path) {
    if (!isPlainObject(current)) {
      return null;
    }
    current = current[key];
  }
  if (isPlainObject(current) && "amount" in current) {
    return parseAmount(current.amount);
  }
  return parseAmount(current);
}

function normalizeImageUrl(value: string | null): string | null {
  if (!value) {
    return null;
  }
  if (value.startsWith("//")) {
    return `https:${value}`;
  }
  return value;
}

function parseAttributes(goodsAttr: string | null): string[] {
  if (!goodsAttr) {
    return [];
  }
  return goodsAttr
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function parseStockFlag(
  raw: Record<string, unknown>,
  availability: "available" | "unavailable",
): boolean | null {
  if (availability === "unavailable") {
    return false;
  }

  if (typeof raw.soldOutStatus === "boolean") {
    if (raw.soldOutStatus) {
      return false;
    }
  }

  const stockText = asString(raw.stock);
  if (stockText !== null) {
    const numeric = Number.parseFloat(stockText.replace(/,/g, ""));
    if (Number.isFinite(numeric)) {
      return numeric > 0;
    }
    return stockText.toLowerCase() !== "0" && stockText.toLowerCase() !== "false";
  }

  if (typeof raw.stock === "boolean") {
    return raw.stock;
  }

  return null;
}

/**
 * Conservative currency extraction: only accept an explicit currency code field.
 * Do not infer from symbols like "$" or from country.
 */
export function extractCurrencyCode(raw: Record<string, unknown>): string | null {
  const candidates = [
    raw.currency,
    raw.currencyCode,
    raw.currency_code,
    isPlainObject(raw.salePrice) ? raw.salePrice.currency : null,
    isPlainObject(raw.salePrice) ? raw.salePrice.currencyCode : null,
    isPlainObject(raw.retailPrice) ? raw.retailPrice.currency : null,
    isPlainObject(raw.retailPrice) ? raw.retailPrice.currencyCode : null,
  ];

  for (const candidate of candidates) {
    const text = asString(candidate);
    if (text && /^[A-Z]{3}$/i.test(text)) {
      return text.toUpperCase();
    }
  }

  return null;
}

export function parseOriginalPrice(raw: Record<string, unknown>): number | null {
  const fromRetail = readNestedAmount(raw, ["retailPrice"]);
  if (fromRetail !== null) {
    return fromRetail;
  }
  return readNestedAmount(raw, ["priceData", "originalPrice", "price"]);
}

export function parseSalePrice(raw: Record<string, unknown>): number | null {
  return readNestedAmount(raw, ["salePrice"]);
}

function productDedupeKey(product: SheinProduct): string {
  if (product.id) {
    return `id:${product.id}`;
  }
  if (product.sku) {
    return `sku:${product.sku}`;
  }
  return `name:${product.name}`;
}

/**
 * Variant identity for collapsing duplicate cart rows under one goods_id.
 * Prefer sku_code; fall back to raw attributes (then prices/stock).
 */
export function variantDedupeKey(variant: SheinVariant): string {
  if (variant.sku) {
    return `sku:${variant.sku}`;
  }
  if (variant.attributes.length > 0) {
    return `attr:${variant.attributes.join("|")}`;
  }
  return `anon:${variant.originalPrice ?? "x"}|${variant.salePrice ?? "x"}|${String(variant.stock)}`;
}

function toVariant(
  raw: Record<string, unknown>,
  availability: "available" | "unavailable",
): SheinVariant {
  return {
    sku: asString(raw.sku_code) ?? asString(raw.skuCode),
    attributes: parseAttributes(asString(raw.goodsAttr)),
    originalPrice: parseOriginalPrice(raw),
    salePrice: parseSalePrice(raw),
    currency: extractCurrencyCode(raw),
    stock: parseStockFlag(raw, availability),
  };
}

type TaggedProduct = {
  product: SheinProduct;
  availability: "available" | "unavailable";
};

/**
 * Whether `candidate` should replace `existing` as the product-level
 * representative. Available beats unavailable; more images wins ties on
 * availability; equal image counts keep the existing (first) row.
 */
function shouldReplaceRepresentative(
  existing: TaggedProduct,
  candidate: TaggedProduct,
): boolean {
  if (existing.availability === "unavailable" && candidate.availability === "available") {
    return true;
  }
  if (existing.availability === "available" && candidate.availability === "unavailable") {
    return false;
  }
  return candidate.product.images.length > existing.product.images.length;
}

/**
 * Prefer an available/in-stock variant when the same variant key appears twice.
 */
function shouldReplaceVariant(
  existing: { variant: SheinVariant; availability: "available" | "unavailable" },
  candidate: { variant: SheinVariant; availability: "available" | "unavailable" },
): boolean {
  if (existing.availability === "unavailable" && candidate.availability === "available") {
    return true;
  }
  if (existing.availability === "available" && candidate.availability === "unavailable") {
    return false;
  }
  if (existing.variant.stock === false && candidate.variant.stock === true) {
    return true;
  }
  return false;
}

export function parseRawProduct(
  rawUnknown: unknown,
  availability: "available" | "unavailable",
): SheinProduct | null {
  if (!isPlainObject(rawUnknown)) {
    return null;
  }

  const id =
    asString(rawUnknown.goods_id) ??
    asString(rawUnknown.goodsId) ??
    null;
  const sku = asString(rawUnknown.sku_code) ?? asString(rawUnknown.skuCode);
  const name = asString(rawUnknown.goods_name) ?? asString(rawUnknown.goodsName);

  // Skip rows that lack both identity and a name — not a usable product.
  if (!name && !id && !sku) {
    return null;
  }

  if (!name) {
    return null;
  }

  const resolvedId = id ?? sku;
  if (!resolvedId) {
    return null;
  }

  const selectedImages = selectProductImages(
    extractCartShareImageCandidates(rawUnknown),
  );
  const primaryImage =
    selectedImages[0] ??
    normalizeImageUrl(
      asString(rawUnknown.goods_img) ?? asString(rawUnknown.goodsImg),
    );

  const variant = toVariant(rawUnknown, availability);
  const social = aggregateSocialAttributes([variant]);

  return {
    id: resolvedId,
    sku,
    name,
    originalPrice: parseOriginalPrice(rawUnknown),
    salePrice: parseSalePrice(rawUnknown),
    currency: extractCurrencyCode(rawUnknown),
    attributes: parseAttributes(asString(rawUnknown.goodsAttr)),
    primaryImage,
    images: selectedImages,
    stock: parseStockFlag(rawUnknown, availability),
    category: null,
    aiCategory: null,
    aiConfidence: null,
    aiReason: null,
    finalCategory: null,
    landedCost: null,
    calculatedPrice: null,
    sellingPrice: null,
    source: "shein",
    variants: [variant],
    sizes: social.sizes,
    colors: social.colors,
  };
}

function asProductArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value;
}

export class SheinProductParser {
  parse(
    raw: CartShareRawResponse,
    sourceUrl: string,
    extractedAt = new Date().toISOString(),
  ): ExtractionResult {
    if (!isPlainObject(raw)) {
      throw new SheinParseError(
        "malformed_response",
        "Cart-share response must be a JSON object.",
      );
    }

    if (!isPlainObject(raw.info)) {
      throw new SheinParseError(
        "missing_info",
        "Cart-share response is missing info object.",
      );
    }

    if (!("normalProducts" in raw.info)) {
      throw new SheinParseError(
        "missing_normal_products",
        "Cart-share response info.normalProducts is missing.",
      );
    }

    if (
      raw.info.normalProducts !== undefined &&
      raw.info.normalProducts !== null &&
      !Array.isArray(raw.info.normalProducts)
    ) {
      throw new SheinParseError(
        "malformed_normal_products",
        "Cart-share response info.normalProducts must be an array.",
      );
    }

    const normalRaw = asProductArray(raw.info.normalProducts);
    const unavailableRaw = asProductArray(raw.info.unavailable);

    const availableTagged: TaggedProduct[] = normalRaw
      .map((item) => parseRawProduct(item, "available"))
      .filter((item): item is SheinProduct => item !== null)
      .map((product) => ({ product, availability: "available" as const }));

    const unavailableTagged: TaggedProduct[] = unavailableRaw
      .map((item) => parseRawProduct(item, "unavailable"))
      .filter((item): item is SheinProduct => item !== null)
      .map((product) => ({ product, availability: "unavailable" as const }));

    // Product-level representative: prefer available over unavailable; if both
    // available, prefer more images; equal image counts keep the first row.
    const byKey = new Map<string, TaggedProduct>();
    // Variant collection for every goods_id (includes rows that lose as representative).
    const variantsByKey = new Map<
      string,
      Map<string, { variant: SheinVariant; availability: "available" | "unavailable" }>
    >();

    const ingest = (tagged: TaggedProduct): void => {
      const key = productDedupeKey(tagged.product);
      const existing = byKey.get(key);
      if (!existing || shouldReplaceRepresentative(existing, tagged)) {
        byKey.set(key, tagged);
      }

      let variantMap = variantsByKey.get(key);
      if (!variantMap) {
        variantMap = new Map();
        variantsByKey.set(key, variantMap);
      }

      for (const variant of tagged.product.variants) {
        const vKey = variantDedupeKey(variant);
        const existingVariant = variantMap.get(vKey);
        const candidate = {
          variant,
          availability: tagged.availability,
        };
        if (!existingVariant || shouldReplaceVariant(existingVariant, candidate)) {
          variantMap.set(vKey, candidate);
        }
      }
    };

    // Seed with unavailable first so available rows can replace representatives,
    // while still recording unavailable-only variants when no available twin exists.
    for (const tagged of unavailableTagged) {
      ingest(tagged);
    }
    for (const tagged of availableTagged) {
      ingest(tagged);
    }

    const taggedProducts = [...byKey.entries()].map(([key, tagged]) => {
      const variantMap = variantsByKey.get(key);
      const variants = variantMap
        ? [...variantMap.values()]
            .sort((a, b) => {
              if (a.availability === b.availability) {
                return 0;
              }
              return a.availability === "available" ? -1 : 1;
            })
            .map((entry) => entry.variant)
        : tagged.product.variants;
      const social = aggregateSocialAttributes(variants);
      return {
        ...tagged,
        product: {
          ...tagged.product,
          variants,
          sizes: social.sizes,
          colors: social.colors,
        },
      };
    });

    taggedProducts.sort((a, b) => {
      if (a.availability === b.availability) {
        return 0;
      }
      return a.availability === "available" ? -1 : 1;
    });
    const products = taggedProducts.map((t) => t.product);
    const availableProducts = taggedProducts.filter(
      (t) => t.availability === "available",
    ).length;
    const unavailableProducts = taggedProducts.filter(
      (t) => t.availability === "unavailable",
    ).length;

    return {
      source: "shein",
      sourceUrl,
      extractedAt,
      totalProducts: products.length,
      availableProducts,
      unavailableProducts,
      products,
    };
  }
}
