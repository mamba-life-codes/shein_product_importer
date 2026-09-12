import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Request, type Response } from "playwright";
import type {
  CartShareAnalysis,
  CartShareRequestCapture,
  CartShareResponseCapture,
  DiscoveredProductFields,
  SafeRequestHeaders,
} from "../types/cartShare.js";

const DEBUG_DIR = path.resolve(process.cwd(), "debug");
const TARGET_PATH = "/bff-api/order/cart/share/landing";
const WAIT_FOR_REQUEST_MS = 45_000;
const SETTLE_AFTER_CAPTURE_MS = 3_000;

const ANDROID_CHROME_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

/** Headers that must never be persisted or printed. */
const SENSITIVE_HEADER_RE =
  /^(cookie|set-cookie|authorization|proxy-authorization|x-csrf|csrf|x-auth|auth|session|token|x-token|x-session|x-api-key|api-key|x-device-id|x-uid|uid)$/i;

const ALLOWED_OTHER_HEADERS = new Set([
  "accept",
  "accept-language",
  "content-type",
  "origin",
  "referer",
  "user-agent",
  "sec-fetch-dest",
  "sec-fetch-mode",
  "sec-fetch-site",
  "sec-ch-ua",
  "sec-ch-ua-mobile",
  "sec-ch-ua-platform",
]);

function nowIso(): string {
  return new Date().toISOString();
}

function headerGet(
  headers: Record<string, string>,
  name: string,
): string | null {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return null;
}

function sanitizeHeaders(headers: Record<string, string>): SafeRequestHeaders {
  const other: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (SENSITIVE_HEADER_RE.test(key)) {
      continue;
    }
    const lower = key.toLowerCase();
    if (
      ALLOWED_OTHER_HEADERS.has(lower) &&
      !["content-type", "accept", "accept-language", "origin", "referer"].includes(
        lower,
      )
    ) {
      other[key] = value;
    }
  }
  return {
    contentType: headerGet(headers, "content-type"),
    accept: headerGet(headers, "accept"),
    acceptLanguage: headerGet(headers, "accept-language"),
    origin: headerGet(headers, "origin"),
    referer: headerGet(headers, "referer"),
    other,
  };
}

function isTargetRequest(url: string, method: string): boolean {
  if (method.toUpperCase() !== "POST") {
    return false;
  }
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname.toLowerCase().includes("shein.com") &&
      parsed.pathname.includes(TARGET_PATH)
    );
  } catch {
    return url.includes(TARGET_PATH);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function keyLooksLike(key: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(key));
}

const ID_KEY_RE =
  /^(goods_?id|product_?id|goodsId|productId|sku_?id|skuId|spu|goods_sn|goodsSn)$/i;
const NAME_KEY_RE =
  /(goods_?name|product_?name|goodsName|productName|item_?name|title|name)$/i;
const SALE_PRICE_KEY_RE =
  /(sale_?price|salePrice|special_?price|specialPrice|discount_?price|discountPrice|price\.?amount|unitPrice|unit_price)$/i;
const LIST_PRICE_KEY_RE =
  /(retail_?price|retailPrice|original_?price|originalPrice|list_?price|listPrice|market_?price|marketPrice)$/i;
const GENERIC_PRICE_KEY_RE = /^(price|amount)$/i;
const CURRENCY_KEY_RE = /(currency|currency_?code|currencyCode|currencySymbol|moneyWithSymbol)/i;
const SIZE_KEY_RE = /(size|attr_value_name|attrValueName|sku_name_part|skuName)/i;
const IMAGE_KEY_RE =
  /(image|img|pic|picture|goods_img|goodsImg|detail_image|detailImage|thumbnail)/i;
const PRODUCTISH_KEY_RE =
  /(goods|product|sku|spu|item|cart_?item|cartItem)/i;

function collectImageUrls(
  value: unknown,
  basePath: string,
  out: { values: string[]; paths: string[] },
  depth = 0,
): void {
  if (depth > 8 || out.values.length >= 40) {
    return;
  }
  if (typeof value === "string") {
    if (
      (/^https?:\/\//i.test(value) || value.startsWith("//")) &&
      (/\.(jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(value) ||
        /ltwebstatic\.com/i.test(value) ||
        /^\/\/img\./i.test(value))
    ) {
      out.values.push(value.startsWith("//") ? `https:${value}` : value);
      out.paths.push(basePath);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      collectImageUrls(item, `${basePath}[${index}]`, out, depth + 1);
    });
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      const next = basePath ? `${basePath}.${key}` : key;
      if (keyLooksLike(key, [IMAGE_KEY_RE]) || typeof child === "string") {
        collectImageUrls(child, next, out, depth + 1);
      } else if (isPlainObject(child) || Array.isArray(child)) {
        collectImageUrls(child, next, out, depth + 1);
      }
    }
  }
}

function collectSizes(
  value: unknown,
  basePath: string,
  out: { values: string[]; paths: string[] },
  depth = 0,
): void {
  if (depth > 8 || out.values.length >= 40) {
    return;
  }
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    if (text && /^(XXS|XS|S|M|L|XL|XXL|XXXL|\d{1,2}(\.\d)?)$/i.test(text)) {
      out.values.push(text);
      out.paths.push(basePath);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      collectSizes(item, `${basePath}[${index}]`, out, depth + 1);
    });
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      const next = basePath ? `${basePath}.${key}` : key;
      if (keyLooksLike(key, [SIZE_KEY_RE, /^goodsAttr$/i, /^attr/i])) {
        if (typeof child === "string" || typeof child === "number") {
          const text = String(child).trim();
          if (text) {
            out.values.push(text);
            out.paths.push(next);
          }
        } else {
          collectSizes(child, next, out, depth + 1);
        }
      } else if (isPlainObject(child) || Array.isArray(child)) {
        collectSizes(child, next, out, depth + 1);
      }
    }
  }
}

function pickField(
  obj: Record<string, unknown>,
  objectPath: string,
  patterns: RegExp[],
): { value: string | null; path: string | null } {
  for (const [key, value] of Object.entries(obj)) {
    if (!keyLooksLike(key, patterns)) {
      continue;
    }
    if (isPlainObject(value)) {
      // Common pattern: { amount: "12.00", amountWithSymbol: "$12.00" }
      const amount =
        asString(value.amount) ??
        asString(value.amountWithSymbol) ??
        asString(value.usdAmount) ??
        asString(value.price) ??
        asString(value.value);
      if (amount) {
        const subKey =
          value.amount !== undefined
            ? "amount"
            : value.amountWithSymbol !== undefined
              ? "amountWithSymbol"
              : value.usdAmount !== undefined
                ? "usdAmount"
                : value.price !== undefined
                  ? "price"
                  : "value";
        return { value: amount, path: `${objectPath}.${key}.${subKey}` };
      }
    }
    const direct = asString(value);
    if (direct) {
      return { value: direct, path: `${objectPath}.${key}` };
    }
  }
  return { value: null, path: null };
}

function scoreProductObject(obj: Record<string, unknown>): number {
  let score = 0;
  for (const key of Object.keys(obj)) {
    if (keyLooksLike(key, [ID_KEY_RE])) score += 3;
    if (keyLooksLike(key, [NAME_KEY_RE])) score += 3;
    if (keyLooksLike(key, [SALE_PRICE_KEY_RE, LIST_PRICE_KEY_RE, GENERIC_PRICE_KEY_RE])) {
      score += 2;
    }
    if (keyLooksLike(key, [IMAGE_KEY_RE])) score += 2;
    if (keyLooksLike(key, [SIZE_KEY_RE])) score += 1;
    if (keyLooksLike(key, [PRODUCTISH_KEY_RE])) score += 1;
  }
  return score;
}

function analyzeProductObject(
  obj: Record<string, unknown>,
  objectPath: string,
): DiscoveredProductFields {
  const productId = pickField(obj, objectPath, [ID_KEY_RE]);
  const name = pickField(obj, objectPath, [NAME_KEY_RE]);
  let salePrice = pickField(obj, objectPath, [SALE_PRICE_KEY_RE]);
  const originalOrListPrice = pickField(obj, objectPath, [LIST_PRICE_KEY_RE]);
  if (!salePrice.value) {
    salePrice = pickField(obj, objectPath, [GENERIC_PRICE_KEY_RE]);
  }
  const currency = pickField(obj, objectPath, [CURRENCY_KEY_RE]);

  const sizes = { values: [] as string[], paths: [] as string[] };
  const imageUrls = { values: [] as string[], paths: [] as string[] };
  collectSizes(obj, objectPath, sizes);
  collectImageUrls(obj, objectPath, imageUrls);

  return {
    productId,
    name,
    originalOrListPrice,
    salePrice,
    currency,
    sizes: {
      values: [...new Set(sizes.values)],
      paths: [...new Set(sizes.paths)],
    },
    imageUrls: {
      values: [...new Set(imageUrls.values)],
      paths: [...new Set(imageUrls.paths)],
    },
    objectPath,
    keysObserved: Object.keys(obj).sort(),
  };
}

function walkForProducts(
  value: unknown,
  currentPath: string,
  products: DiscoveredProductFields[],
  fieldPaths: Record<string, string[]>,
  seenPaths: Set<string>,
): void {
  if (products.length >= 200) {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      const next = currentPath ? `${currentPath}[${index}]` : `[${index}]`;
      walkForProducts(item, next, products, fieldPaths, seenPaths);
    });
    return;
  }

  if (!isPlainObject(value)) {
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    const next = currentPath ? `${currentPath}.${key}` : key;
    if (!fieldPaths[key]) {
      fieldPaths[key] = [];
    }
    if (fieldPaths[key].length < 20 && !fieldPaths[key].includes(next)) {
      fieldPaths[key].push(next);
    }
    walkForProducts(child, next, products, fieldPaths, seenPaths);
  }

  const score = scoreProductObject(value);
  const hasId = Object.keys(value).some((k) => keyLooksLike(k, [ID_KEY_RE]));
  const hasName = Object.keys(value).some((k) => keyLooksLike(k, [NAME_KEY_RE]));
  if (score >= 5 && (hasId || hasName) && !seenPaths.has(currentPath)) {
    seenPaths.add(currentPath);
    products.push(analyzeProductObject(value, currentPath || "$"));
  }
}

function analyzeResponseBody(
  bodyText: string,
  responseIsJson: boolean,
  status: number | null,
  contentType: string | null,
  finalUrl: string,
  endpointObserved: boolean,
  notes: string[],
): CartShareAnalysis {
  const sizeBytes = Buffer.byteLength(bodyText, "utf8");
  const fieldPaths: Record<string, string[]> = {};
  const products: DiscoveredProductFields[] = [];

  if (responseIsJson) {
    try {
      const parsed: unknown = JSON.parse(bodyText);
      walkForProducts(parsed, "", products, fieldPaths, new Set());
    } catch (error) {
      notes.push(
        `JSON parse failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  } else {
    notes.push("Response body is not JSON; product walk skipped.");
  }

  const imageCount = products.reduce(
    (sum, product) => sum + product.imageUrls.values.length,
    0,
  );

  const possibleNextSteps: string[] = [];
  if (!endpointObserved) {
    possibleNextSteps.push(
      "Re-run with mobile context and confirm cart share landing navigation still triggers the observed POST.",
    );
  } else if (products.length === 0) {
    possibleNextSteps.push(
      "Inspect raw response keys in cart-share-response.json for nested structures the heuristic missed.",
    );
    possibleNextSteps.push(
      "Check whether the landing POST returns a shell/error and product data arrives in a later observed request.",
    );
  } else {
    possibleNextSteps.push(
      "STOP: inspect raw product field paths before designing any ImportedProduct model or extractor.",
    );
  }

  return {
    endpointObserved,
    status,
    contentType,
    responseIsJson,
    productDataFound: products.length > 0,
    productCount: products.length,
    products,
    fieldPaths,
    imageCount,
    possibleNextSteps,
    finalUrl,
    notes,
    responseSizeBytes: sizeBytes,
  };
}

export async function captureCartShareLanding(initialUrl: string): Promise<{
  request: CartShareRequestCapture | null;
  response: CartShareResponseCapture | null;
  analysis: CartShareAnalysis;
}> {
  const notes: string[] = [];
  const capture: {
    request: CartShareRequestCapture | null;
    response: CartShareResponseCapture | null;
  } = {
    request: null,
    response: null,
  };

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    userAgent: ANDROID_CHROME_UA,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  const onRequest = (request: Request): void => {
    if (!isTargetRequest(request.url(), request.method())) {
      return;
    }
    if (capture.request) {
      return;
    }
    capture.request = {
      url: request.url(),
      method: request.method(),
      contentType: headerGet(request.headers(), "content-type"),
      body: request.postData(),
      headers: sanitizeHeaders(request.headers()),
      capturedAt: nowIso(),
    };
  };

  const onResponse = async (response: Response): Promise<void> => {
    const request = response.request();
    if (!isTargetRequest(request.url(), request.method())) {
      return;
    }
    if (capture.response) {
      return;
    }

    if (!capture.request) {
      capture.request = {
        url: request.url(),
        method: request.method(),
        contentType: headerGet(request.headers(), "content-type"),
        body: request.postData(),
        headers: sanitizeHeaders(request.headers()),
        capturedAt: nowIso(),
      };
    }

    const contentType = headerGet(response.headers(), "content-type");
    let bodyText = "";
    try {
      bodyText = await response.text();
    } catch (error) {
      notes.push(
        `Failed to read response body: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const responseIsJson = Boolean(
      (contentType && /json/i.test(contentType)) ||
        /^\s*[{[]/.test(bodyText),
    );

    capture.response = {
      status: response.status(),
      contentType,
      bodyText,
      responseIsJson,
      sizeBytes: Buffer.byteLength(bodyText, "utf8"),
      capturedAt: nowIso(),
    };
  };

  page.on("request", onRequest);
  page.on("response", (response) => {
    void onResponse(response);
  });

  try {
    // commit is more reliable here; landing page can hang before domcontentloaded.
    await page.goto(initialUrl, {
      waitUntil: "commit",
      timeout: 45_000,
    });
  } catch (error) {
    notes.push(
      `goto error: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // Wait for OneLink JS chain → cart/share/landing and the observed POST.
  const deadline = Date.now() + WAIT_FOR_REQUEST_MS;
  while (Date.now() < deadline && !capture.response) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  // If OneLink did not complete, open the previously observed landing URL for this share.
  if (!capture.response) {
    const observedLanding =
      "https://m.shein.com/cart/share/landing?shc=2_RSoxnSX30Fo&group_id=835216485&local_country=OTHER&url_from=GM75265065440&cart_share=1";
    notes.push(
      `POST not seen after OneLink wait; navigating to previously observed landing URL: ${observedLanding}`,
    );
    try {
      await page.goto(observedLanding, {
        waitUntil: "commit",
        timeout: 45_000,
      });
    } catch (error) {
      notes.push(
        `landing goto error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const landingDeadline = Date.now() + 40_000;
    while (Date.now() < landingDeadline && !capture.response) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  await new Promise((resolve) => setTimeout(resolve, SETTLE_AFTER_CAPTURE_MS));

  const finalUrl = page.url();
  if (!/cart\/share\/landing/i.test(finalUrl)) {
    notes.push(`Expected cart share landing URL; final URL was: ${finalUrl}`);
  }
  if (!capture.request || !capture.response) {
    notes.push(
      "Observed POST /bff-api/order/cart/share/landing was not captured in this run.",
    );
  }

  await context.close();
  await browser.close();

  const analysis = analyzeResponseBody(
    capture.response?.bodyText ?? "",
    capture.response?.responseIsJson ?? false,
    capture.response?.status ?? null,
    capture.response?.contentType ?? null,
    finalUrl,
    Boolean(capture.request && capture.response),
    notes,
  );

  await saveArtifacts(capture.request, capture.response, analysis);
  return {
    request: capture.request,
    response: capture.response,
    analysis,
  };
}

async function saveArtifacts(
  request: CartShareRequestCapture | null,
  response: CartShareResponseCapture | null,
  analysis: CartShareAnalysis,
): Promise<void> {
  await mkdir(DEBUG_DIR, { recursive: true });

  await writeFile(
    path.join(DEBUG_DIR, "cart-share-request.json"),
    `${JSON.stringify(request, null, 2)}\n`,
    "utf8",
  );

  if (response?.responseIsJson) {
    // Prefer pretty-printed JSON when valid.
    let payload: unknown = response.bodyText;
    try {
      payload = JSON.parse(response.bodyText);
    } catch {
      payload = { raw: response.bodyText };
    }
    await writeFile(
      path.join(DEBUG_DIR, "cart-share-response.json"),
      `${JSON.stringify(
        {
          status: response.status,
          contentType: response.contentType,
          sizeBytes: response.sizeBytes,
          capturedAt: response.capturedAt,
          body: payload,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
  } else {
    await writeFile(
      path.join(DEBUG_DIR, "cart-share-response.txt"),
      response?.bodyText ?? "",
      "utf8",
    );
    await writeFile(
      path.join(DEBUG_DIR, "cart-share-response.json"),
      `${JSON.stringify(
        {
          status: response?.status ?? null,
          contentType: response?.contentType ?? null,
          sizeBytes: response?.sizeBytes ?? 0,
          capturedAt: response?.capturedAt ?? null,
          responseIsJson: false,
          note: "Body saved to cart-share-response.txt",
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
  }

  await writeFile(
    path.join(DEBUG_DIR, "cart-share-analysis.json"),
    `${JSON.stringify(analysis, null, 2)}\n`,
    "utf8",
  );
}

export function printCartShareReport(analysis: CartShareAnalysis): void {
  console.log("\n=== Cart share landing response discovery ===\n");
  console.log(`1. Response status: ${analysis.status ?? "(none)"}`);
  console.log(`2. Response size: ${analysis.responseSizeBytes} bytes`);
  console.log(`3. Whether JSON: ${analysis.responseIsJson ? "yes" : "no"}`);
  console.log(`4. Number of products: ${analysis.productCount}`);

  const namePaths = [
    ...new Set(
      analysis.products
        .map((p) => p.name.path)
        .filter((p): p is string => Boolean(p)),
    ),
  ];
  const originalPaths = [
    ...new Set(
      analysis.products
        .map((p) => p.originalOrListPrice.path)
        .filter((p): p is string => Boolean(p)),
    ),
  ];
  const salePaths = [
    ...new Set(
      analysis.products
        .map((p) => p.salePrice.path)
        .filter((p): p is string => Boolean(p)),
    ),
  ];
  const sizePaths = [
    ...new Set(analysis.products.flatMap((p) => p.sizes.paths)),
  ];
  const imagePaths = [
    ...new Set(analysis.products.flatMap((p) => p.imageUrls.paths)),
  ];
  const idPaths = [
    ...new Set(
      analysis.products
        .map((p) => p.productId.path)
        .filter((p): p is string => Boolean(p)),
    ),
  ];
  const productIds = analysis.products
    .map((p) => p.productId.value)
    .filter((v): v is string => Boolean(v));

  const fieldNames = [
    ...new Set(analysis.products.flatMap((p) => p.keysObserved)),
  ].sort();

  console.log(`5. Product field names: ${fieldNames.join(", ") || "(none)"}`);
  console.log(
    `6. Original price field: ${originalPaths.join(" | ") || "(not found)"}`,
  );
  console.log(`7. Sale price field: ${salePaths.join(" | ") || "(not found)"}`);
  console.log(`8. Name field: ${namePaths.join(" | ") || "(not found)"}`);
  console.log(`9. Size field: ${sizePaths.join(" | ") || "(not found)"}`);
  console.log(`10. Image field: ${imagePaths.join(" | ") || "(not found)"}`);
  console.log(
    `11. Product IDs: ${productIds.length ? productIds.join(", ") : "(none)"}`,
  );

  const requiredOk =
    analysis.productCount > 0 &&
    namePaths.length > 0 &&
    (salePaths.length > 0 || originalPaths.length > 0) &&
    imagePaths.length > 0;
  console.log(
    `12. Whether all required information appears available: ${requiredOk ? "likely yes (name + price + images present; verify sizes per product)" : "not clearly — inspect raw response"}`,
  );

  if (analysis.products.length > 0) {
    console.log("\n--- Per-product discovery (raw paths, not normalized) ---");
    const toPrint = analysis.products.slice(0, 5);
    for (const [index, product] of toPrint.entries()) {
      console.log(`\nProduct #${index + 1} @ ${product.objectPath}`);
      console.log(`  Product ID: ${product.productId.value ?? "(none)"} (${product.productId.path ?? "n/a"})`);
      console.log(`  Name: ${product.name.value ?? "(none)"} (${product.name.path ?? "n/a"})`);
      console.log(
        `  Original/list price: ${product.originalOrListPrice.value ?? "(none)"} (${product.originalOrListPrice.path ?? "n/a"})`,
      );
      console.log(
        `  Sale price: ${product.salePrice.value ?? "(none)"} (${product.salePrice.path ?? "n/a"})`,
      );
      console.log(
        `  Currency: ${product.currency.value ?? "(none)"} (${product.currency.path ?? "n/a"})`,
      );
      console.log(
        `  Sizes/attrs: ${product.sizes.values.join(", ") || "(none)"} (${product.sizes.paths.join(" | ") || "n/a"})`,
      );
      console.log(`  Number of images: ${product.imageUrls.values.length}`);
      console.log(
        `  Image URLs: ${product.imageUrls.values.slice(0, 5).join(" | ") || "(none)"}`,
      );
      if (product.imageUrls.paths[0]) {
        console.log(`  Image path example: ${product.imageUrls.paths[0]}`);
      }
    }
    if (analysis.products.length > 5) {
      console.log(
        `\n(Showing 5 of ${analysis.products.length} products; full list in debug/cart-share-analysis.json)`,
      );
    }
  }

  if (analysis.notes.length > 0) {
    console.log("\nNotes:");
    for (const note of analysis.notes) {
      console.log(`- ${note}`);
    }
  }

  console.log("\nWrote:");
  console.log("  ./debug/cart-share-request.json");
  console.log("  ./debug/cart-share-response.json");
  console.log("  ./debug/cart-share-analysis.json");
}
