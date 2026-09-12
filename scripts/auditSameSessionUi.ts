/**
 * PROBLEM 3 — same-session UI vs cart-share JSON comparison.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type Response } from "playwright";

const SHARED_URL =
  "https://onelink.shein.com/47/5yqq6rklt7js?shc=2_RSoxnSX30Fo";
const UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const TARGET = "/bff-api/order/cart/share/landing";

type RawProduct = {
  goods_id?: string | number;
  goods_name?: string;
  goodsAttr?: string;
  sku_code?: string;
  salePrice?: { amount?: string; amountWithSymbol?: string };
  retailPrice?: { amount?: string; amountWithSymbol?: string };
};

async function main(): Promise<void> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: UA,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  const responsePromise = page.waitForResponse(
    (res: Response) =>
      res.request().method() === "POST" && res.url().includes(TARGET),
    { timeout: 45_000 },
  );

  await page.goto(SHARED_URL, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  const apiRes = await responsePromise;
  const raw = (await apiRes.json()) as {
    info?: { normalProducts?: RawProduct[]; unavailable?: RawProduct[] };
  };
  await page.waitForTimeout(5_000);
  for (let i = 0; i < 10; i += 1) {
    await page.evaluate(() => window.scrollBy(0, 1200));
    await page.waitForTimeout(400);
  }

  const uiRows = await page.evaluate(() => {
    return Array.from(
      document.querySelectorAll(".bsc-cart-item-share__wrap"),
    ).map((el, index) => {
      const root = el as HTMLElement;
      return {
        index,
        name:
          (
            root.querySelector(
              ".bsc-cart-item-goods-title__content",
            ) as HTMLElement | null
          )?.innerText?.trim() || null,
        attr:
          (
            root.querySelector(
              ".bsc-cart-item-goods-sale-attr__text",
            ) as HTMLElement | null
          )?.innerText?.trim() || null,
        priceBlock:
          (
            root.querySelector(
              ".bsc-cart-item-goods-price, .bsc-cart-item-share__price",
            ) as HTMLElement | null
          )?.innerText?.trim() || null,
      };
    });
  });

  const normal = raw.info?.normalProducts ?? [];
  const comparisons = [];
  const seen = new Set<string>();
  for (const row of uiRows) {
    if (!row.name || !row.attr || comparisons.length >= 8) continue;
    const rawProduct = normal.find(
      (p) => p.goods_name === row.name && p.goodsAttr === row.attr,
    );
    if (!rawProduct) continue;
    const id = String(rawProduct.goods_id);
    if (seen.has(id)) continue;
    seen.add(id);
    const uiPrices = row.priceBlock?.match(/\$\d+(?:\.\d+)?/g) ?? [];
    comparisons.push({
      goods_id: id,
      uiAttr: row.attr,
      uiPrices,
      uiPriceBlock: row.priceBlock,
      rawSale: rawProduct.salePrice?.amountWithSymbol,
      rawRetail: rawProduct.retailPrice?.amountWithSymbol,
      saleInUi: uiPrices.includes(
        String(rawProduct.salePrice?.amountWithSymbol),
      ),
      retailInUi: uiPrices.includes(
        String(rawProduct.retailPrice?.amountWithSymbol),
      ),
      nameMatch: row.name === rawProduct.goods_name,
      attrMatch: row.attr === rawProduct.goodsAttr,
    });
  }

  const report = {
    investigatedAt: new Date().toISOString(),
    finalUrl: page.url(),
    uiRowCount: uiRows.length,
    normalCount: normal.length,
    comparisons,
    allSaleMatch: comparisons.every((c) => c.saleInUi),
    allRetailMatchWhenShown: comparisons.every(
      (c) =>
        c.retailInUi ||
        c.rawSale === c.rawRetail ||
        (c.uiPrices.length === 1 && c.saleInUi),
    ),
  };

  mkdirSync("debug/product-audit", { recursive: true });
  writeFileSync(
    "debug/product-audit/same-session-ui-vs-json.json",
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
