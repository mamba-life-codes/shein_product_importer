/**
 * PROBLEM 3 — precise UI vs extractor comparison (investigation only).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { SheinClient } from "../src/shein/SheinClient.js";
import { SheinProductParser } from "../src/shein/SheinProductParser.js";

const SHARED_URL =
  "https://onelink.shein.com/47/5yqq6rklt7js?shc=2_RSoxnSX30Fo";
const UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

type RawProduct = Record<string, unknown> & {
  goods_id?: unknown;
  goods_name?: string;
  goodsAttr?: string;
  goods_img?: string;
  sku_code?: string;
  stock?: unknown;
  soldOutStatus?: unknown;
  unit_discount?: unknown;
  salePrice?: { amount?: string; amountWithSymbol?: string };
  retailPrice?: { amount?: string; amountWithSymbol?: string };
  discountPrice?: { amount?: string };
};

function imageBase(url: string | null | undefined): string | null {
  if (!url) return null;
  const normalized = url.replace(/^\/\//, "https://");
  const file = normalized.split("/").pop() ?? "";
  return file
    .replace(/_thumbnail.*$/i, "")
    .replace(/\.(avif|webp|jpe?g|png).*$/i, "");
}

async function main(): Promise<void> {
  const client = new SheinClient();
  const fetched = await client.fetchCartShareResponse(SHARED_URL);
  const extracted = new SheinProductParser().parse(
    fetched.raw,
    fetched.sourceUrl,
  );
  const info = (fetched.raw as { info?: Record<string, unknown> }).info;
  if (!info) throw new Error("missing info");
  const normal = (info.normalProducts as RawProduct[]) ?? [];
  const unavailable = (info.unavailable as RawProduct[]) ?? [];

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: UA,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(SHARED_URL, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.waitForTimeout(8_000);
  for (let i = 0; i < 12; i += 1) {
    await page.evaluate(() => window.scrollBy(0, 1200));
    await page.waitForTimeout(500);
  }

  const uiRows = await page.evaluate(() => {
    const wraps = Array.from(
      document.querySelectorAll(".bsc-cart-item-share__wrap"),
    );
    return wraps.map((el, index) => {
      const root = el as HTMLElement;
      const name =
        (
          root.querySelector(
            ".bsc-cart-item-goods-title__content",
          ) as HTMLElement | null
        )?.innerText?.trim() || null;
      const attr =
        (
          root.querySelector(
            ".bsc-cart-item-goods-sale-attr__text",
          ) as HTMLElement | null
        )?.innerText?.trim() || null;
      const priceBlock =
        (
          root.querySelector(
            ".bsc-cart-item-goods-price, .bsc-cart-item-share__price",
          ) as HTMLElement | null
        )?.innerText?.trim() || null;
      const img = root.querySelector(
        "img.lazyload, img",
      ) as HTMLImageElement | null;
      return {
        index,
        name,
        attr,
        priceBlock,
        imageSrc:
          img?.getAttribute("src") || img?.getAttribute("data-src") || null,
        text: root.innerText.replace(/\s+/g, " ").trim().slice(0, 350),
      };
    });
  });

  const comparisons: unknown[] = [];
  const seen = new Set<string>();
  for (const row of uiRows) {
    if (comparisons.length >= 5) break;
    if (!row.name || !row.attr) continue;
    const key = `${row.name}|${row.attr}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const raw =
      normal.find(
        (p) => p.goods_name === row.name && p.goodsAttr === row.attr,
      ) ??
      unavailable.find(
        (p) => p.goods_name === row.name && p.goodsAttr === row.attr,
      );
    if (!raw) continue;

    const id = String(raw.goods_id);
    const extractedProduct = extracted.products.find((p) => p.id === id);
    const uiPrices = row.priceBlock?.match(/\$\d+(?:\.\d+)?/g) ?? [];

    comparisons.push({
      goods_id: id,
      ui: row,
      raw: {
        goods_name: raw.goods_name,
        goodsAttr: raw.goodsAttr,
        sku_code: raw.sku_code,
        sale: raw.salePrice?.amount,
        retail: raw.retailPrice?.amount,
        saleSymbol: raw.salePrice?.amountWithSymbol,
        retailSymbol: raw.retailPrice?.amountWithSymbol,
        unit_discount: raw.unit_discount,
        discountPrice: raw.discountPrice?.amount,
        stock: raw.stock,
        soldOutStatus: raw.soldOutStatus,
      },
      extracted: extractedProduct
        ? {
            name: extractedProduct.name,
            attributes: extractedProduct.attributes,
            originalPrice: extractedProduct.originalPrice,
            salePrice: extractedProduct.salePrice,
            currency: extractedProduct.currency,
            sku: extractedProduct.sku,
            stock: extractedProduct.stock,
          }
        : null,
      checks: {
        nameMatch: row.name === raw.goods_name,
        attrMatchUiToRaw: row.attr === raw.goodsAttr,
        uiShowsSaleSymbol: uiPrices.includes(
          String(raw.salePrice?.amountWithSymbol),
        ),
        uiShowsRetailSymbol: uiPrices.includes(
          String(raw.retailPrice?.amountWithSymbol),
        ),
        extractedSaleEqualsRaw:
          extractedProduct?.salePrice === Number(raw.salePrice?.amount),
        extractedOriginalEqualsRaw:
          extractedProduct?.originalPrice === Number(raw.retailPrice?.amount),
        extractedAttrEqualsUiAttr: extractedProduct
          ? extractedProduct.attributes.join(" / ") === row.attr
          : false,
        extractedSkuEqualsThisRowSku:
          extractedProduct?.sku === raw.sku_code,
      },
    });
  }

  const velvetUi = uiRows.filter((r) =>
    (r.name || "").includes("Velvet Ring Boxes"),
  );
  const velvetRaw = normal.filter((p) => String(p.goods_id) === "186629660");
  const velvetExtracted = extracted.products.find((p) => p.id === "186629660");

  let withUnitDiscount = 0;
  let withRetailDiscountPercent = 0;
  for (const p of normal) {
    if (
      p.unit_discount != null &&
      p.unit_discount !== "" &&
      Number(p.unit_discount) !== 0
    ) {
      withUnitDiscount += 1;
    }
    if (
      (p as { retailDiscountPercent?: unknown }).retailDiscountPercent !=
        null &&
      Number((p as { retailDiscountPercent?: unknown }).retailDiscountPercent) !==
        0
    ) {
      withRetailDiscountPercent += 1;
    }
  }

  // Pick 5 distinct goods_ids from UI for summary
  const distinctUi: typeof uiRows = [];
  const seenGoods = new Set<string>();
  for (const row of uiRows) {
    if (!row.name || !row.attr) continue;
    const raw = normal.find(
      (p) => p.goods_name === row.name && p.goodsAttr === row.attr,
    );
    if (!raw) continue;
    const id = String(raw.goods_id);
    if (seenGoods.has(id)) continue;
    seenGoods.add(id);
    distinctUi.push(row);
    if (distinctUi.length >= 5) break;
  }

  const distinctComparisons = distinctUi.map((row) => {
    const raw = normal.find(
      (p) => p.goods_name === row.name && p.goodsAttr === row.attr,
    )!;
    const id = String(raw.goods_id);
    const extractedProduct = extracted.products.find((p) => p.id === id)!;
    const uiPrices = row.priceBlock?.match(/\$\d+(?:\.\d+)?/g) ?? [];
    return {
      goods_id: id,
      uiName: row.name,
      uiAttr: row.attr,
      uiPriceBlock: row.priceBlock,
      uiPrices,
      rawSale: raw.salePrice?.amountWithSymbol,
      rawRetail: raw.retailPrice?.amountWithSymbol,
      extractedSale: extractedProduct.salePrice,
      extractedOriginal: extractedProduct.originalPrice,
      extractedAttr: extractedProduct.attributes.join(" / "),
      extractedSku: extractedProduct.sku,
      rawSku: raw.sku_code,
      matches: {
        name: row.name === extractedProduct.name,
        saleInUi: uiPrices.includes(String(raw.salePrice?.amountWithSymbol)),
        retailInUi: uiPrices.includes(
          String(raw.retailPrice?.amountWithSymbol),
        ),
        attrKeptAfterDedupe:
          extractedProduct.attributes.join(" / ") === row.attr,
        skuKeptAfterDedupe: extractedProduct.sku === raw.sku_code,
      },
    };
  });

  const report = {
    investigatedAt: new Date().toISOString(),
    finalUrl: fetched.finalUrl,
    uiRowCount: uiRows.length,
    extractCounts: {
      total: extracted.totalProducts,
      available: extracted.availableProducts,
      unavailable: extracted.unavailableProducts,
    },
    rawCounts: { normal: normal.length, unavailable: unavailable.length },
    allProductSize: info.allProductSize,
    promoStats: { withUnitDiscount, withRetailDiscountPercent },
    velvetVariantCase: {
      uiVariantCount: velvetUi.length,
      uiAttrs: velvetUi.map((v) => v.attr),
      rawVariantCount: velvetRaw.length,
      rawAttrs: velvetRaw.map((p) => ({
        attr: p.goodsAttr,
        sku: p.sku_code,
      })),
      extractedKept: velvetExtracted
        ? { attr: velvetExtracted.attributes, sku: velvetExtracted.sku }
        : null,
    },
    distinctComparisons,
    firstComparisons: comparisons,
  };

  mkdirSync("debug/product-audit", { recursive: true });
  writeFileSync(
    "debug/product-audit/ui-vs-extractor-v2.json",
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(
    JSON.stringify(
      {
        uiRowCount: uiRows.length,
        distinctComparisons,
        velvet: report.velvetVariantCase,
        promoStats: report.promoStats,
        allProductSize: info.allProductSize,
      },
      null,
      2,
    ),
  );
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
