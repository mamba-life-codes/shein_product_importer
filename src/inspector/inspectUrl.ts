import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Page } from "playwright";
import type {
  EmbeddedJsonSummary,
  IndicatorFinding,
  IndicatorSource,
  InspectionResult,
  InspectionStatus,
  ScriptSummary,
} from "../types/inspection.js";

const DEBUG_DIR = path.resolve(process.cwd(), "debug");
const MAX_PREVIEW = 400;
const MAX_FINDINGS_PER_CATEGORY = 40;

const BLOCK_PATTERNS = [
  /captcha/i,
  /are you a human/i,
  /access denied/i,
  /permission denied/i,
  /robot check/i,
  /bot detection/i,
  /cf-challenge/i,
  /challenge-platform/i,
  /verify you are human/i,
  /security check/i,
  /unusual traffic/i,
];

const PRODUCT_ID_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: "goods_id query", re: /[?&]goods_id=(\d+)/gi },
  { label: "goodsId query", re: /[?&]goodsId=(\d+)/gi },
  { label: "productId query", re: /[?&]product[_-]?id=([\w-]+)/gi },
  { label: "sku query", re: /[?&]sku(?:_id)?=([\w-]+)/gi },
  { label: "p- path segment", re: /\/p-(\d+)\.html/gi },
  { label: "goods path segment", re: /\/goods[_-]?(\d+)/gi },
  { label: "goods_id in text", re: /"goods_id"\s*:\s*"?(\d+)"?/gi },
  { label: "goodsId in text", re: /"goodsId"\s*:\s*"?(\d+)"?/gi },
  { label: "product_id in text", re: /"product[_]?[Ii]d"\s*:\s*"?([\w-]+)"?/gi },
  { label: "sku_id in text", re: /"sku[_]?[Ii]d"\s*:\s*"?([\w-]+)"?/gi },
];

const IMAGE_URL_RE =
  /https?:\/\/[^\s"'<>\\]+?\.(?:jpg|jpeg|png|webp|gif)(?:\?[^\s"'<>\\]*)?/gi;

const PRICE_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: "currency symbol amount", re: /(?:USD|EUR|GBP|ILS|₪|\$|€|£)\s?\d+(?:[.,]\d{2})?/g },
  { label: "salePrice field", re: /"salePrice"\s*:\s*"?([\d.]+)"?/gi },
  { label: "retailPrice field", re: /"retailPrice"\s*:\s*"?([\d.]+)"?/gi },
  { label: "originalPrice field", re: /"original[_]?[Pp]rice"\s*:\s*"?([\d.]+)"?/gi },
  { label: "price field", re: /"price"\s*:\s*"?([\d.]+)"?/gi },
  { label: "amount field", re: /"amount"\s*:\s*"?([\d.]+)"?/gi },
];

const SIZE_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: "attr_value_name size-like", re: /"attr_value_name"\s*:\s*"((?:XXS|XS|S|M|L|XL|XXL|XXXL|\d{1,2}))"/gi },
  { label: "sizeName field", re: /"sizeName"\s*:\s*"([^"]+)"/gi },
  { label: "size_name field", re: /"size_name"\s*:\s*"([^"]+)"/gi },
  { label: "sizes array snippet", re: /"sizes?"\s*:\s*\[[^\]]{0,200}\]/gi },
  { label: "clothing size token", re: /\b(?:XXS|XS|S|M|L|XL|XXL|XXXL)\b/g },
];

const EMBEDDED_STATE_PATTERNS: Array<{ kind: string; re: RegExp }> = [
  {
    kind: "window.__INITIAL_STATE__",
    re: /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});?\s*(?:<\/script>|window\.)/i,
  },
  {
    kind: "window.__NUXT__",
    re: /window\.__NUXT__\s*=\s*(\{[\s\S]*?\});?\s*(?:<\/script>|window\.)/i,
  },
  {
    kind: "window.__PRELOADED_STATE__",
    re: /window\.__PRELOADED_STATE__\s*=\s*(\{[\s\S]*?\});?\s*(?:<\/script>|window\.)/i,
  },
  {
    kind: "__NEXT_DATA__",
    re: /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
  },
];

function truncate(value: string, max = MAX_PREVIEW): string {
  if (value.length <= max) {
    return value;
  }
  return `${value.slice(0, max)}…`;
}

function uniqueFindings(findings: IndicatorFinding[]): IndicatorFinding[] {
  const seen = new Set<string>();
  const out: IndicatorFinding[] = [];
  for (const finding of findings) {
    const key = `${finding.source}|${finding.label}|${finding.value}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(finding);
    if (out.length >= MAX_FINDINGS_PER_CATEGORY) {
      break;
    }
  }
  return out;
}

function pushMatchFindings(
  target: IndicatorFinding[],
  source: IndicatorSource,
  text: string,
  patterns: Array<{ label: string; re: RegExp }>,
): void {
  for (const { label, re } of patterns) {
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      const value = match[1] ?? match[0];
      target.push({
        source,
        label,
        value: truncate(value.trim()),
      });
      if (target.length >= MAX_FINDINGS_PER_CATEGORY * 2) {
        return;
      }
    }
  }
}

function looksBlocked(title: string, html: string, bodyText: string): string | null {
  const haystacks = [title, bodyText.slice(0, 5000), html.slice(0, 20000)];
  for (const haystack of haystacks) {
    for (const pattern of BLOCK_PATTERNS) {
      if (pattern.test(haystack)) {
        return `Matched block indicator: ${pattern.source}`;
      }
    }
  }
  return null;
}

function collectFromText(
  source: IndicatorSource,
  text: string,
  buckets: {
    products: IndicatorFinding[];
    images: IndicatorFinding[];
    prices: IndicatorFinding[];
    sizes: IndicatorFinding[];
  },
): void {
  pushMatchFindings(buckets.products, source, text, PRODUCT_ID_PATTERNS);

  IMAGE_URL_RE.lastIndex = 0;
  let imageMatch: RegExpExecArray | null;
  while ((imageMatch = IMAGE_URL_RE.exec(text)) !== null) {
    buckets.images.push({
      source,
      label: "image url",
      value: truncate(imageMatch[0], 300),
    });
    if (buckets.images.length >= MAX_FINDINGS_PER_CATEGORY * 2) {
      break;
    }
  }

  pushMatchFindings(buckets.prices, source, text, PRICE_PATTERNS);
  pushMatchFindings(buckets.sizes, source, text, SIZE_PATTERNS);
}

function tryParseJson(raw: string): unknown | null {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function topLevelKeys(value: unknown): string[] {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return Object.keys(value as Record<string, unknown>).slice(0, 40);
  }
  return [];
}

function extractJsonLd(html: string): EmbeddedJsonSummary[] {
  const results: EmbeddedJsonSummary[] = [];
  const re =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const raw = match[1]?.trim() ?? "";
    const parsed = tryParseJson(raw);
    results.push({
      source: "json_ld",
      kind: "application/ld+json",
      topLevelKeys: topLevelKeys(parsed),
      preview: truncate(raw),
    });
  }
  return results;
}

function extractEmbeddedState(html: string): EmbeddedJsonSummary[] {
  const results: EmbeddedJsonSummary[] = [];
  for (const { kind, re } of EMBEDDED_STATE_PATTERNS) {
    re.lastIndex = 0;
    const match = re.exec(html);
    if (!match?.[1]) {
      continue;
    }
    const raw = match[1].trim();
    const parsed = tryParseJson(raw);
    results.push({
      source: "embedded_json",
      kind,
      topLevelKeys: topLevelKeys(parsed),
      preview: truncate(raw),
    });
  }
  return results;
}

function extractMetaTags(html: string): IndicatorFinding[] {
  const findings: IndicatorFinding[] = [];
  const metaRe =
    /<meta\s+[^>]*(?:property|name)=["']([^"']+)["'][^>]*content=["']([^"']*)["'][^>]*>/gi;
  const metaReAlt =
    /<meta\s+[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']([^"']+)["'][^>]*>/gi;

  const interesting = /product|og:|twitter:|price|image|title|description|sku|brand/i;

  let match: RegExpExecArray | null;
  while ((match = metaRe.exec(html)) !== null) {
    const name = match[1] ?? "";
    const content = match[2] ?? "";
    if (!interesting.test(name) && !interesting.test(content)) {
      continue;
    }
    findings.push({
      source: "meta_tag",
      label: name,
      value: truncate(content),
    });
  }
  while ((match = metaReAlt.exec(html)) !== null) {
    const content = match[1] ?? "";
    const name = match[2] ?? "";
    if (!interesting.test(name) && !interesting.test(content)) {
      continue;
    }
    findings.push({
      source: "meta_tag",
      label: name,
      value: truncate(content),
    });
  }
  return findings;
}

async function summarizeScripts(page: Page): Promise<ScriptSummary[]> {
  return page.evaluate(() => {
    const scripts = Array.from(document.querySelectorAll("script"));
    return scripts.slice(0, 80).map((script) => {
      const text = script.textContent ?? "";
      return {
        type: script.getAttribute("type"),
        src: script.getAttribute("src"),
        preview: text ? text.slice(0, 200) : null,
        length: text.length,
      };
    });
  });
}

async function collectVisibleHints(page: Page): Promise<{
  bodyText: string;
  productLinks: string[];
  imageSrcs: string[];
}> {
  return page.evaluate(() => {
    const bodyText = document.body?.innerText?.slice(0, 20000) ?? "";
    const productLinks = Array.from(document.querySelectorAll("a[href]"))
      .map((a) => (a as HTMLAnchorElement).href)
      .filter((href) => /goods|product|\/p-\d+|sku/i.test(href))
      .slice(0, 40);
    const imageSrcs = Array.from(document.querySelectorAll("img[src]"))
      .map((img) => (img as HTMLImageElement).src)
      .filter(Boolean)
      .slice(0, 40);
    return { bodyText, productLinks, imageSrcs };
  });
}

export function validateSheinUrl(raw: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "Not a valid URL." };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "URL must use http or https." };
  }

  const host = url.hostname.toLowerCase();
  if (!host.includes("shein")) {
    return {
      ok: false,
      reason: `Hostname "${host}" does not look like a SHEIN URL.`,
    };
  }

  return { ok: true, url };
}

export async function inspectUrl(inputUrl: string): Promise<InspectionResult> {
  const notes: string[] = [];
  const inspectedAt = new Date().toISOString();

  const validation = validateSheinUrl(inputUrl);
  if (!validation.ok) {
    const result: InspectionResult = {
      inputUrl,
      finalUrl: "",
      title: "",
      status: "invalid_url",
      notes: [validation.reason],
      productIndicators: [],
      imageIndicators: [],
      priceIndicators: [],
      sizeIndicators: [],
      scriptsFound: [],
      embeddedJsonFound: [],
      inspectedAt,
    };
    await saveDebugArtifacts(result, "");
    return result;
  }

  const browser = await chromium.launch({
    headless: true,
  });

  let status: InspectionStatus = "ok";
  let finalUrl = "";
  let title = "";
  let html = "";
  let scriptsFound: ScriptSummary[] = [];
  const products: IndicatorFinding[] = [];
  const images: IndicatorFinding[] = [];
  const prices: IndicatorFinding[] = [];
  const sizes: IndicatorFinding[] = [];
  let embeddedJsonFound: EmbeddedJsonSummary[] = [];

  try {
    const page = await browser.newPage();

    // Default browser UA only — no fingerprint spoofing or stealth plugins.
    const response = await page.goto(validation.url.toString(), {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });

    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {
      notes.push("networkidle wait timed out; continuing with current DOM.");
    });

    // Extra settle time for client-rendered content without interacting past blocks.
    await new Promise((resolve) => setTimeout(resolve, 2_000));

    finalUrl = page.url();
    title = await page.title();
    html = await page.content();

    const httpStatus = response?.status();
    if (httpStatus) {
      notes.push(`HTTP status: ${httpStatus}`);
      if (httpStatus === 403 || httpStatus === 429 || httpStatus === 503) {
        status = "blocked";
        notes.push(`HTTP ${httpStatus} suggests access restriction.`);
      }
    }

    const visible = await collectVisibleHints(page);
    scriptsFound = await summarizeScripts(page);

    const blockReason = looksBlocked(title, html, visible.bodyText);
    if (blockReason) {
      status = "blocked";
      notes.push(blockReason);
      notes.push("Access appears blocked. No bypass was attempted.");
    }

    collectFromText("url", finalUrl, { products, images, prices, sizes });
    collectFromText("page_title", title, { products, images, prices, sizes });
    collectFromText("visible_html", visible.bodyText, {
      products,
      images,
      prices,
      sizes,
    });

    for (const link of visible.productLinks) {
      products.push({
        source: "visible_html",
        label: "product-related href",
        value: truncate(link, 300),
      });
      collectFromText("visible_html", link, { products, images, prices, sizes });
    }

    for (const src of visible.imageSrcs) {
      images.push({
        source: "visible_html",
        label: "img[src]",
        value: truncate(src, 300),
      });
    }

    const metaFindings = extractMetaTags(html);
    for (const meta of metaFindings) {
      if (/image/i.test(meta.label) || /\.(jpg|jpeg|png|webp|gif)/i.test(meta.value)) {
        images.push(meta);
      } else if (/price/i.test(meta.label) || /price/i.test(meta.value)) {
        prices.push(meta);
      } else if (/product|sku|og:url|og:title/i.test(meta.label)) {
        products.push(meta);
      } else {
        products.push(meta);
      }
    }

    embeddedJsonFound = [...extractJsonLd(html), ...extractEmbeddedState(html)];

    for (const embedded of embeddedJsonFound) {
      const source: IndicatorSource =
        embedded.source === "json_ld" ? "json_ld" : "embedded_json";
      collectFromText(source, embedded.preview, {
        products,
        images,
        prices,
        sizes,
      });
    }

    // Scan inline script bodies via HTML (pattern-based, not invented selectors).
    collectFromText("script_tag", html, { products, images, prices, sizes });

    if (status === "ok" && products.length === 0 && images.length === 0) {
      notes.push(
        "Page loaded, but no strong product/image/price/size indicators were matched by the inspector heuristics.",
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    notes.push(message);
    if (/timeout/i.test(message)) {
      status = "timeout";
    } else if (status === "ok") {
      status = "error";
    }
  } finally {
    await browser.close();
  }

  const result: InspectionResult = {
    inputUrl,
    finalUrl,
    title,
    status,
    notes,
    productIndicators: uniqueFindings(products),
    imageIndicators: uniqueFindings(images),
    priceIndicators: uniqueFindings(prices),
    sizeIndicators: uniqueFindings(sizes),
    scriptsFound,
    embeddedJsonFound,
    inspectedAt,
  };

  await saveDebugArtifacts(result, html);
  return result;
}

async function saveDebugArtifacts(
  result: InspectionResult,
  html: string,
): Promise<void> {
  await mkdir(DEBUG_DIR, { recursive: true });
  await writeFile(
    path.join(DEBUG_DIR, "inspection.json"),
    `${JSON.stringify(result, null, 2)}\n`,
    "utf8",
  );
  await writeFile(path.join(DEBUG_DIR, "page.html"), html || "", "utf8");
}
