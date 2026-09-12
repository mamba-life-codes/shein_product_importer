/**
 * PROBLEM 3 — compare shared-cart UI vs extractor for ~5 products.
 * Investigation only; no business logic changes.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { SheinClient } from "../src/shein/SheinClient.js";
import { SheinProductParser } from "../src/shein/SheinProductParser.js";

const SHARED_URL =
  "https://onelink.shein.com/47/5yqq6rklt7js?shc=2_RSoxnSX30Fo";

const ANDROID_CHROME_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

type UiCard = {
  index: number;
  nameText: string | null;
  priceTexts: string[];
  attrText: string | null;
  imageSrc: string | null;
  rawInnerText: string;
};

async function main(): Promise<void> {
  const client = new SheinClient();
  const fetched = await client.fetchCartShareResponse(SHARED_URL);
  const parser = new SheinProductParser();
  const extracted = parser.parse(fetched.raw, fetched.sourceUrl);

  const outDir = path.resolve("debug/product-audit");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    path.join(outDir, "live-cart-share-raw.json"),
    `${JSON.stringify(fetched.raw, null, 2)}\n`,
  );
  writeFileSync(
    path.join(outDir, "live-extracted.json"),
    `${JSON.stringify(extracted, null, 2)}\n`,
  );

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: ANDROID_CHROME_UA,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  await page.goto(SHARED_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(8_000);

  // Scroll to load more cards if virtualized.
  for (let i = 0; i < 6; i += 1) {
    await page.evaluate(() => window.scrollBy(0, 900));
    await page.waitForTimeout(800);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1000);

  const uiCards: UiCard[] = await page.evaluate(() => {
    const cards = Array.from(
      document.querySelectorAll(
        ".bsc-cart-item, [class*='cart-item'], [class*='CartItem']",
      ),
    );
    const results: UiCard[] = [];
    for (let i = 0; i < Math.min(cards.length, 12); i += 1) {
      const el = cards[i] as HTMLElement;
      const nameEl =
        el.querySelector(
          ".bsc-cart-item-goods-name, [class*='goods-name'], [class*='GoodsName']",
        ) ?? el.querySelector("h3, h4, .title, [class*='title']");
      const priceEls = Array.from(
        el.querySelectorAll(
          "[class*='price'], [class*='Price'], .bsc-cart-item-price, .sale-price, .retail-price",
        ),
      ) as HTMLElement[];
      const attrEl = el.querySelector(
        "[class*='attr'], [class*='Attr'], [class*='sku'], [class*='size']",
      ) as HTMLElement | null;
      const img = el.querySelector("img") as HTMLImageElement | null;
      const priceTexts = [
        ...new Set(
          priceEls
            .map((p) => (p.innerText || p.textContent || "").trim())
            .filter(Boolean),
        ),
      ];
      results.push({
        index: i,
        nameText: (nameEl as HTMLElement | null)?.innerText?.trim() || null,
        priceTexts,
        attrText: attrEl?.innerText?.trim() || null,
        imageSrc: img?.src || img?.getAttribute("data-src") || null,
        rawInnerText: (el.innerText || "").slice(0, 500),
      });
    }
    return results;
  });

  // Also collect page-level price-looking strings near first products
  const pageSnapshot = {
    finalUrl: page.url(),
    title: await page.title(),
    cardCount: uiCards.length,
    sampleHtmlSnippet: await page.evaluate(() => {
      const el = document.querySelector(
        ".bsc-cart-item, [class*='cart-item']",
      ) as HTMLElement | null;
      return el ? el.outerHTML.slice(0, 4000) : null;
    }),
  };

  const comparisons = [];
  for (let i = 0; i < Math.min(5, uiCards.length, extracted.products.length); i += 1) {
    const ui = uiCards[i];
    // Match by image filename or name substring
    let product =
      extracted.products.find((p) => {
        if (!ui.imageSrc || !p.primaryImage) return false;
        const a = ui.imageSrc.split("/").pop()?.split("?")[0];
        const b = p.primaryImage.split("/").pop()?.split("?")[0];
        return Boolean(a && b && a === b);
      }) ?? null;

    if (!product && ui.nameText) {
      const needle = ui.nameText.slice(0, 40).toLowerCase();
      product =
        extracted.products.find((p) =>
          p.name.toLowerCase().includes(needle),
        ) ?? null;
    }

    if (!product) {
      product = extracted.products[i] ?? null;
    }

    const uiJoined = ui.rawInnerText.replace(/\s+/g, " ");
    const saleStr = product?.salePrice != null ? String(product.salePrice) : null;
    const origStr =
      product?.originalPrice != null ? String(product.originalPrice) : null;

    comparisons.push({
      uiIndex: i,
      matchedProductId: product?.id ?? null,
      ui: {
        nameText: ui.nameText,
        priceTexts: ui.priceTexts,
        attrText: ui.attrText,
        imageSrc: ui.imageSrc,
        rawInnerText: ui.rawInnerText,
      },
      extractor: product
        ? {
            id: product.id,
            name: product.name,
            originalPrice: product.originalPrice,
            salePrice: product.salePrice,
            currency: product.currency,
            attributes: product.attributes,
            stock: product.stock,
            primaryImage: product.primaryImage,
          }
        : null,
      checks: {
        nameAppearsInUi: product
          ? uiJoined.toLowerCase().includes(product.name.slice(0, 30).toLowerCase())
          : false,
        salePriceAppearsInUi: saleStr
          ? uiJoined.includes(saleStr) ||
            ui.priceTexts.some((t) => t.includes(saleStr))
          : null,
        originalPriceAppearsInUi: origStr
          ? uiJoined.includes(origStr) ||
            ui.priceTexts.some((t) => t.includes(origStr))
          : null,
        attrAppearsInUi: product?.attributes?.length
          ? product.attributes.some((a) =>
              uiJoined.toLowerCase().includes(a.toLowerCase()),
            )
          : null,
      },
    });
  }

  const report = {
    investigatedAt: new Date().toISOString(),
    sourceUrl: SHARED_URL,
    finalUrl: fetched.finalUrl,
    extractCounts: {
      total: extracted.totalProducts,
      available: extracted.availableProducts,
      unavailable: extracted.unavailableProducts,
    },
    pageSnapshot,
    uiCards,
    comparisons,
  };

  writeFileSync(
    path.join(outDir, "ui-vs-extractor.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );

  await browser.close();
  console.log(
    JSON.stringify(
      {
        extractCounts: report.extractCounts,
        uiCardCount: uiCards.length,
        comparisons: comparisons.map((c) => ({
          id: c.matchedProductId,
          checks: c.checks,
          uiPrices: c.ui.priceTexts,
          sale: c.extractor?.salePrice,
          original: c.extractor?.originalPrice,
        })),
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
