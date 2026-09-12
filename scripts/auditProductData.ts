/**
 * PROBLEM 3 — one-off data audit (investigation only).
 * Does not change extraction/pricing logic.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SheinProductParser } from "../src/shein/SheinProductParser.js";

function collectKeys(
  obj: unknown,
  prefix = "",
  depth = 0,
  out = new Map<string, { type: string; sample: unknown }>(),
): Map<string, { type: string; sample: unknown }> {
  if (!obj || typeof obj !== "object" || depth > 5) {
    return out;
  }
  if (Array.isArray(obj)) {
    if (obj.length && typeof obj[0] === "object") {
      collectKeys(obj[0], `${prefix}[]`, depth + 1, out);
    }
    return out;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const p = prefix ? `${prefix}.${k}` : k;
    const t =
      v === null
        ? "null"
        : Array.isArray(v)
          ? `array(${v.length})`
          : typeof v;
    if (!out.has(p)) {
      out.set(p, { type: t, sample: null });
    }
    const entry = out.get(p)!;
    if (
      entry.sample === null &&
      v !== null &&
      v !== undefined &&
      (typeof v !== "object" || Array.isArray(v))
    ) {
      entry.sample =
        typeof v === "string" && v.length > 140 ? `${v.slice(0, 140)}…` : v;
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      collectKeys(v, p, depth + 1, out);
    }
    if (Array.isArray(v) && v[0] && typeof v[0] === "object") {
      collectKeys(v[0], `${p}[]`, depth + 1, out);
    }
  }
  return out;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function priceDump(p: Record<string, unknown>) {
  const pd = asRecord(p.priceData) ?? {};
  const sale = asRecord(p.salePrice);
  const retail = asRecord(p.retailPrice);
  return {
    goods_id: p.goods_id,
    goods_name: String(p.goods_name ?? "").slice(0, 90),
    goodsAttr: p.goodsAttr,
    sku_code: p.sku_code,
    quantityCandidates: {
      quantity: p.quantity,
      goods_number: p.goods_number,
      qty: p.qty,
      num: p.num,
      productNum: p.productNum,
      cart_num: p.cart_num,
      goodsNum: p.goodsNum,
    },
    stock: p.stock,
    soldOutStatus: p.soldOutStatus,
    retailPrice: retail,
    salePrice: sale,
    unitDiscount: p.unitDiscount ?? null,
    discountPrice: p.discountPrice ?? null,
    priceData: pd,
    currencyFields: {
      currency: p.currency,
      currencyCode: p.currencyCode,
      saleCurrency: sale?.currency ?? sale?.currencyCode,
      retailCurrency: retail?.currency ?? retail?.currencyCode,
      saleSymbol: sale?.amountWithSymbol,
      retailSymbol: retail?.amountWithSymbol,
      usdAmount: sale?.usdAmount,
      priceShowStyle: p.priceShowStyle,
    },
    priceLikeTopKeys: Object.keys(p).filter((k) =>
      /price|amount|discount|currency|money|retail|sale|promo/i.test(k),
    ),
    allTopKeys: Object.keys(p).sort(),
  };
}

async function main(): Promise<void> {
  const wrap = JSON.parse(
    readFileSync("debug/cart-share-response.json", "utf8"),
  ) as { body: Record<string, unknown> };
  const body = wrap.body;
  const info = asRecord(body.info);
  if (!info) {
    throw new Error("Missing info in cart-share response");
  }

  const normal = Array.isArray(info.normalProducts)
    ? (info.normalProducts as Record<string, unknown>[])
    : [];
  const unavailable = Array.isArray(info.unavailable)
    ? (info.unavailable as Record<string, unknown>[])
    : [];

  const agg = new Map<
    string,
    { type: string; sample: unknown; presentIn: number }
  >();
  for (const p of [...normal, ...unavailable]) {
    const keys = collectKeys(p);
    for (const [fieldPath, meta] of keys) {
      if (!agg.has(fieldPath)) {
        agg.set(fieldPath, {
          type: meta.type,
          sample: meta.sample,
          presentIn: 0,
        });
      }
      const a = agg.get(fieldPath)!;
      a.presentIn += 1;
      if (!a.sample && meta.sample != null) {
        a.sample = meta.sample;
      }
    }
  }

  const samples = normal.slice(0, 12).map(priceDump);
  const unavailSamples = unavailable.map(priceDump);

  const idCounts = new Map<string, unknown[]>();
  for (const p of [...normal, ...unavailable]) {
    const id = String(p.goods_id);
    if (!idCounts.has(id)) {
      idCounts.set(id, []);
    }
    const sale = asRecord(p.salePrice);
    const retail = asRecord(p.retailPrice);
    idCounts.get(id)!.push({
      goodsAttr: p.goodsAttr,
      sku_code: p.sku_code,
      sale: sale?.amount,
      retail: retail?.amount,
      qty: p.quantity ?? p.goods_number ?? p.qty ?? p.productNum,
      stock: p.stock,
    });
  }
  const duplicateIds = [...idCounts.entries()].filter(([, v]) => v.length > 1);

  const parser = new SheinProductParser();
  const result = parser.parse(
    body,
    "https://onelink.shein.com/47/5yqq6rklt7js?shc=2_RSoxnSX30Fo",
  );
  const fresh = JSON.parse(
    readFileSync("output/products.json", "utf8"),
  ) as {
    totalProducts: number;
    availableProducts: number;
    unavailableProducts: number;
    extractedAt: string;
    products: Array<{
      id: string;
      name: string;
      originalPrice: number | null;
      salePrice: number | null;
      currency: string | null;
      attributes: string[];
      stock: boolean | null;
      primaryImage: string | null;
      images: string[];
      sku: string | null;
    }>;
  };

  const compare10 = normal.slice(0, 10).map((p) => {
    const norm = fresh.products.find((x) => x.id === String(p.goods_id));
    const sale = asRecord(p.salePrice);
    const retail = asRecord(p.retailPrice);
    const pd = asRecord(p.priceData);
    const originalPrice = asRecord(asRecord(pd?.originalPrice)?.price);
    const suggested = asRecord(asRecord(pd?.suggestedSalePrice)?.price);
    return {
      goods_id: p.goods_id,
      rawName: p.goods_name,
      normName: norm?.name,
      nameMatch: norm?.name === p.goods_name,
      rawRetail: retail?.amount,
      rawSale: sale?.amount,
      rawRetailSymbol: retail?.amountWithSymbol,
      rawSaleSymbol: sale?.amountWithSymbol,
      priceDataOriginal: originalPrice?.amount ?? null,
      priceDataSuggested: suggested?.amount ?? null,
      normOriginal: norm?.originalPrice,
      normSale: norm?.salePrice,
      normCurrency: norm?.currency,
      rawAttr: p.goodsAttr,
      normAttr: norm?.attributes,
      sku: p.sku_code,
      stock: p.stock,
      soldOutStatus: p.soldOutStatus,
      normStock: norm?.stock,
      goods_img: p.goods_img,
      primaryImage: norm?.primaryImage,
      imagesLen: norm?.images?.length,
    };
  });

  let both = 0;
  let onlySale = 0;
  let onlyOrig = 0;
  let neither = 0;
  let equal = 0;
  let saleLtOrig = 0;
  let saleGtOrig = 0;
  const currencySymbols = new Set<string>();
  const discounts: Array<{
    id: unknown;
    o: number;
    s: number;
    ratio: string;
  }> = [];

  for (const p of normal) {
    const retail = asRecord(p.retailPrice);
    const sale = asRecord(p.salePrice);
    const o =
      retail?.amount != null ? Number(retail.amount) : null;
    const s = sale?.amount != null ? Number(sale.amount) : null;
    if (sale?.amountWithSymbol) {
      currencySymbols.add(
        String(sale.amountWithSymbol).replace(/[\d.,\s]/g, ""),
      );
    }
    if (retail?.amountWithSymbol) {
      currencySymbols.add(
        String(retail.amountWithSymbol).replace(/[\d.,\s]/g, ""),
      );
    }
    if (o != null && s != null) {
      both += 1;
      if (o === s) {
        equal += 1;
      } else if (s < o) {
        saleLtOrig += 1;
        discounts.push({
          id: p.goods_id,
          o,
          s,
          ratio: (s / o).toFixed(3),
        });
      } else {
        saleGtOrig += 1;
      }
    } else if (s != null) {
      onlySale += 1;
    } else if (o != null) {
      onlyOrig += 1;
    } else {
      neither += 1;
    }
  }

  const sizeRelated = new Set<string>();
  const attrParts = {
    withSlash: 0,
    looksLikeSize: 0,
    samples: [] as Array<{
      id: unknown;
      goodsAttr: unknown;
      sku: unknown;
      parts: string[];
    }>,
  };
  const sizeLike =
    /^(XXS|XS|S|M|L|XL|XXL|XXXL|one-size|One Size|OS|\d+Y|\d+)$/i;
  for (const p of normal) {
    for (const k of Object.keys(p)) {
      if (/size|sku|skc|attr|variant|color|qty|quantity|number|stock|mall|sn/i.test(k)) {
        sizeRelated.add(k);
      }
    }
    const parts = String(p.goodsAttr ?? "")
      .split("/")
      .map((x) => x.trim())
      .filter(Boolean);
    if (String(p.goodsAttr ?? "").includes("/")) {
      attrParts.withSlash += 1;
    }
    if (parts.some((x) => sizeLike.test(x))) {
      attrParts.looksLikeSize += 1;
    }
    if (attrParts.samples.length < 20) {
      attrParts.samples.push({
        id: p.goods_id,
        goodsAttr: p.goodsAttr,
        sku: p.sku_code,
        parts,
      });
    }
  }

  // Normalized currency / price completeness from fresh extract
  const currencyNull = fresh.products.filter((p) => p.currency === null).length;
  const imagesCount = {
    zero: fresh.products.filter((p) => p.images.length === 0).length,
    one: fresh.products.filter((p) => p.images.length === 1).length,
    multi: fresh.products.filter((p) => p.images.length > 1).length,
  };

  const outDir = path.resolve("debug/product-audit");
  mkdirSync(outDir, { recursive: true });

  writeFileSync(
    path.join(outDir, "raw-field-inventory.json"),
    `${JSON.stringify(
      {
        infoTopKeys: Object.keys(info),
        productFieldPresence: [...agg.entries()]
          .map(([fieldPath, meta]) => ({
            path: fieldPath,
            ...meta,
            of: normal.length + unavailable.length,
          }))
          .sort((a, b) => a.path.localeCompare(b.path)),
        allProductSizeType: Array.isArray(info.allProductSize)
          ? `array(${info.allProductSize.length})`
          : typeof info.allProductSize,
        allProductSizeSample: Array.isArray(info.allProductSize)
          ? info.allProductSize.slice(0, 5)
          : info.allProductSize,
      },
      null,
      2,
    )}\n`,
  );

  writeFileSync(
    path.join(outDir, "price-samples-12.json"),
    `${JSON.stringify(
      {
        samples,
        unavailSamples,
        stats: {
          both,
          onlySale,
          onlyOrig,
          neither,
          equal,
          saleLtOrig,
          saleGtOrig,
          currencySymbols: [...currencySymbols],
          discountExamples: discounts.slice(0, 10),
        },
      },
      null,
      2,
    )}\n`,
  );

  writeFileSync(
    path.join(outDir, "duplicate-goods-ids.json"),
    `${JSON.stringify(
      {
        totalNormal: normal.length,
        totalUnavailable: unavailable.length,
        uniqueGoodsIds: idCounts.size,
        duplicates: duplicateIds.map(([id, rows]) => ({
          goods_id: id,
          occurrences: rows.length,
          rows,
        })),
      },
      null,
      2,
    )}\n`,
  );

  writeFileSync(
    path.join(outDir, "raw-vs-normalized-10.json"),
    `${JSON.stringify(
      {
        parseFromSavedCapture: {
          total: result.totalProducts,
          available: result.availableProducts,
          unavailable: result.unavailableProducts,
        },
        freshExtract: {
          total: fresh.totalProducts,
          available: fresh.availableProducts,
          unavailable: fresh.unavailableProducts,
          extractedAt: fresh.extractedAt,
        },
        currencyNullCount: currencyNull,
        imagesCount,
        compare10,
      },
      null,
      2,
    )}\n`,
  );

  writeFileSync(
    path.join(outDir, "size-variant-scan.json"),
    `${JSON.stringify(
      {
        sizeRelatedTopKeys: [...sizeRelated].sort(),
        attrParts,
        skuPresent: normal.filter((p) => p.sku_code).length,
        skcFields: normal.slice(0, 8).map((p) => ({
          id: p.goods_id,
          skc: p.skc,
          skc_name: p.skc_name,
          goods_sn: p.goods_sn,
          productRelationID: p.productRelationID,
          mall_code: p.mall_code,
          goodsAttr: p.goodsAttr,
          sku_code: p.sku_code,
        })),
      },
      null,
      2,
    )}\n`,
  );

  console.log(
    JSON.stringify(
      {
        normal: normal.length,
        unavailable: unavailable.length,
        unique: idCounts.size,
        duplicates: duplicateIds.length,
        fresh: {
          total: fresh.totalProducts,
          available: fresh.availableProducts,
          unavailable: fresh.unavailableProducts,
          currencyNull,
          imagesCount,
        },
        priceStats: {
          both,
          onlySale,
          onlyOrig,
          neither,
          equal,
          saleLtOrig,
          saleGtOrig,
          currencySymbols: [...currencySymbols],
        },
        infoKeys: Object.keys(info),
        sampleTopKeys: Object.keys(normal[0] ?? {}).sort(),
        sizeRelated: [...sizeRelated].sort(),
        attrWithSizeLike: attrParts,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
