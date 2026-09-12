import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import {
  extractCartShareImageCandidates,
  extractGalleryImageCandidates,
} from "./images/extractCartShareImageCandidates.js";
import { probeImageUrl } from "./images/probeImageUrl.js";
import { selectProductImages } from "./images/selectProductImages.js";
import type { ImageCandidate, SelectedProductImages } from "./images/types.js";
import { SheinClient } from "./shein/SheinClient.js";
import { SheinProductParser } from "./shein/SheinProductParser.js";

const ANDROID_CHROME_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function loadRawResponse(sharedUrl: string | undefined): Promise<{
  sourceUrl: string;
  raw: unknown;
  mode: "live" | "fixture";
}> {
  const fixtureFlag = process.argv.includes("--fixture");
  if (fixtureFlag || !sharedUrl) {
    const fixturePath = path.resolve(
      process.cwd(),
      "tests/fixtures/cart-share-response.full.json",
    );
    const raw = JSON.parse(await readFile(fixturePath, "utf8")) as unknown;
    return {
      sourceUrl: "fixture:cart-share-response.full.json",
      raw,
      mode: "fixture",
    };
  }

  const client = new SheinClient();
  const fetched = await client.fetchCartShareResponse(sharedUrl);
  return {
    sourceUrl: fetched.sourceUrl,
    raw: fetched.raw,
    mode: "live",
  };
}

async function fetchObservedGallery(
  goodsIds: string[],
  landingUrl: string,
): Promise<Record<string, unknown>> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    userAgent: ANDROID_CHROME_UA,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const out: Record<string, unknown> = {};

  try {
    await page.goto(landingUrl, { waitUntil: "commit", timeout: 45_000 });
    await new Promise((r) => setTimeout(r, 8_000));

    for (const goodsId of goodsIds) {
      const result = await page.evaluate(async (id) => {
        const url =
          `/bff-api/product/get_goods_detail_image?_ver=1.1.8&_lang=en&mallCode=1&billno=&isQueryIsPaidMember=1&isQueryCanTrail=0&goods_id=${id}&isHideEstimatePriceInfo=1&specialSceneType=0`;
        const response = await fetch(url, {
          credentials: "include",
          headers: { accept: "application/json" },
        });
        return {
          status: response.status,
          body: await response.text(),
        };
      }, goodsId);

      let parsed: unknown = null;
      try {
        parsed = JSON.parse(result.body);
      } catch {
        parsed = { parseError: true, body: result.body.slice(0, 200) };
      }
      out[goodsId] = { httpStatus: result.status, response: parsed };
    }
  } finally {
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }

  return out;
}

async function main(): Promise<void> {
  const sharedUrl = process.argv.find((arg) => arg.startsWith("http"));
  const { sourceUrl, raw, mode } = await loadRawResponse(sharedUrl);

  if (!isPlainObject(raw) || !isPlainObject(raw.info)) {
    throw new Error("Invalid cart-share raw response.");
  }

  const parser = new SheinProductParser();
  const extraction = parser.parse(raw as never, sourceUrl);

  const normal = Array.isArray(raw.info.normalProducts)
    ? raw.info.normalProducts
    : [];
  const unavailable = Array.isArray(raw.info.unavailable)
    ? raw.info.unavailable
    : [];
  const rows = [...normal, ...unavailable];

  const byId = new Map<string, { row: Record<string, unknown>; availability: "available" | "unavailable" }>();
  for (const row of unavailable) {
    if (!isPlainObject(row)) continue;
    const id = String(row.goods_id ?? "");
    if (id) byId.set(id, { row, availability: "unavailable" });
  }
  for (const row of normal) {
    if (!isPlainObject(row)) continue;
    const id = String(row.goods_id ?? "");
    if (id) byId.set(id, { row, availability: "available" });
  }

  const inspections: SelectedProductImages[] = [];
  for (const [goodsId, entry] of byId) {
    const candidates = extractCartShareImageCandidates(entry.row);
    const images = selectProductImages(candidates);
    inspections.push({
      goodsId,
      name: String(entry.row.goods_name ?? ""),
      availability: entry.availability,
      rawCandidateCount: candidates.length,
      selectedCount: images.length,
      candidates,
      images,
    });
  }

  // Detailed sample: first 10 available products
  const sample = inspections
    .filter((item) => item.availability === "available")
    .slice(0, 10);

  const landingUrl =
    sharedUrl && /onelink|shein\.com/i.test(sharedUrl)
      ? "https://m.shein.com/cart/share/landing?shc=2_RSoxnSX30Fo&group_id=835216485&local_country=OTHER&url_from=GM75265065440&cart_share=1"
      : "https://m.shein.com/cart/share/landing?shc=2_RSoxnSX30Fo&group_id=835216485&local_country=OTHER&url_from=GM75265065440&cart_share=1";

  let galleryByGoodsId: Record<string, unknown> = {};
  if (mode === "live" || process.argv.includes("--probe-gallery")) {
    galleryByGoodsId = await fetchObservedGallery(
      sample.map((item) => item.goodsId),
      landingUrl,
    );
  }

  // Merge observed gallery candidates into sample reports when present.
  const sampleWithGallery = sample.map((item) => {
    const galleryResponse = galleryByGoodsId[item.goodsId] as
      | { response?: { info?: { goods_images?: unknown } } }
      | undefined;
    const galleryImages = galleryResponse?.response?.info?.goods_images;
    const galleryCandidates = extractGalleryImageCandidates(galleryImages, 100);
    const merged: ImageCandidate[] = [
      ...item.candidates,
      ...galleryCandidates,
    ];
    const selected = selectProductImages(merged);
    return {
      ...item,
      galleryCandidateCount: galleryCandidates.length,
      galleryApi: galleryResponse ?? null,
      candidates: merged,
      rawCandidateCount: merged.length,
      selectedCount: selected.length,
      images: selected,
    };
  });

  // Probe a small set of selected image URLs (not hundreds).
  const urlsToProbe = [
    ...new Set(sampleWithGallery.flatMap((item) => item.images)),
  ].slice(0, 12);
  const probes = [];
  for (const url of urlsToProbe) {
    probes.push(await probeImageUrl(url));
  }

  const selectedCounts = inspections.map((item) => item.selectedCount);
  const summary = {
    productsWith4: selectedCounts.filter((n) => n === 4).length,
    productsWith3: selectedCounts.filter((n) => n === 3).length,
    productsWith2: selectedCounts.filter((n) => n === 2).length,
    productsWith1: selectedCounts.filter((n) => n === 1).length,
    productsWith0: selectedCounts.filter((n) => n === 0).length,
  };

  const report = {
    sourceUrl,
    mode,
    extractedAt: new Date().toISOString(),
    extractionTotals: {
      totalProducts: extraction.totalProducts,
      availableProducts: extraction.availableProducts,
      unavailableProducts: extraction.unavailableProducts,
    },
    currentExtractorImageBehavior:
      "SheinProductParser previously exposed only primaryImage from goods_img; now also fills images[] via selectProductImages from cart-share candidates.",
    observedGalleryEndpoint:
      "GET /bff-api/product/get_goods_detail_image (observed during cart-share product click)",
    summary,
    sampleProducts: sampleWithGallery,
    urlProbes: probes,
    allProducts: inspections.map((item) => ({
      goodsId: item.goodsId,
      name: item.name,
      availability: item.availability,
      rawCandidateCount: item.rawCandidateCount,
      selectedCount: item.selectedCount,
      images: item.images,
    })),
  };

  const debugDir = path.resolve(process.cwd(), "debug");
  const outputDir = path.resolve(process.cwd(), "output");
  await mkdir(debugDir, { recursive: true });
  await mkdir(outputDir, { recursive: true });
  await writeFile(
    path.join(debugDir, "image-inspection.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(outputDir, "product-images.json"),
    `${JSON.stringify(
      {
        source: "shein",
        sourceUrl,
        extractedAt: report.extractedAt,
        products: inspections.map((item) => ({
          goodsId: item.goodsId,
          name: item.name,
          images: item.images,
        })),
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  console.log("SHEIN IMAGE INSPECTION");
  console.log(`mode: ${mode}`);
  console.log(`products: ${inspections.length}`);
  console.log(
    `selected image counts => 4:${summary.productsWith4} 3:${summary.productsWith3} 2:${summary.productsWith2} 1:${summary.productsWith1} 0:${summary.productsWith0}`,
  );
  console.log("\nSample (10 products):");
  for (const item of sampleWithGallery) {
    console.log(
      `\n- ${item.name.slice(0, 70)}\n  goods_id=${item.goodsId} availability=${item.availability}\n  rawCandidates=${item.rawCandidateCount} galleryCandidates=${item.galleryCandidateCount} selected=${item.selectedCount}\n  images=${item.images.join(" | ") || "(none)"}`,
    );
  }
  console.log("\nURL probes:");
  for (const probe of probes) {
    console.log(
      `  ${probe.status} ${probe.contentType} ${probe.sizeBytes}B redirected=${probe.redirected} ok=${probe.ok} ${probe.url.slice(0, 100)}`,
    );
  }
  console.log("\nWrote debug/image-inspection.json");
  console.log("Wrote output/product-images.json");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
