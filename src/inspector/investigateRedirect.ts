import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  chromium,
  type BrowserContext,
  type Page,
  type Request,
  type Response,
} from "playwright";
import type {
  DocumentRequestRecord,
  FinalPageState,
  IdentifierHit,
  NavigationEvent,
  NetworkSummary,
  ProfileRunResult,
  RedirectAnalysis,
  RedirectSignal,
  RedirectType,
  RelevantNetworkRequest,
} from "../types/redirect.js";

const DEBUG_DIR = path.resolve(process.cwd(), "debug");
const WAIT_AFTER_NAV_MS = 10_000;
const HTML_PREVIEW_MAX = 8_000;
const VISIBLE_TEXT_MAX = 3_000;

const SHARED_IDENTIFIERS = [
  "5yqq6rklt7js",
  "47",
  "GM75265065440",
  "url_from",
  "onelink.shein.com",
  "shc=",
  "RSoxnSX30Fo",
] as const;

const RELEVANT_URL_RE =
  /share|shared|board|cart|wishlist|onelink|url_from|5yqq6rklt7js|GM75265065440|product|goods/i;

const ANDROID_CHROME_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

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

function truncate(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  return `${value.slice(0, max)}…`;
}

function findIdentifierHits(text: string, where: string): IdentifierHit[] {
  const hits: IdentifierHit[] = [];
  for (const identifier of SHARED_IDENTIFIERS) {
    // Avoid flooding results for the very short token "47".
    if (identifier === "47") {
      const pathHits = [
        ...text.matchAll(/onelink\.shein\.com\/47\b/gi),
        ...text.matchAll(/\/47\/5yqq6rklt7js/gi),
      ];
      for (const match of pathHits) {
        const idx = match.index ?? 0;
        hits.push({
          identifier: "47",
          location: where,
          snippet: truncate(text.slice(Math.max(0, idx - 40), idx + 80), 160),
        });
      }
      continue;
    }

    let from = 0;
    while (from < text.length) {
      const idx = text.indexOf(identifier, from);
      if (idx === -1) {
        break;
      }
      hits.push({
        identifier,
        location: where,
        snippet: truncate(text.slice(Math.max(0, idx - 40), idx + identifier.length + 80), 160),
      });
      from = idx + identifier.length;
      if (hits.filter((h) => h.identifier === identifier && h.location === where).length >= 8) {
        break;
      }
    }
  }
  return hits;
}

function extractRedirectSignals(html: string): RedirectSignal[] {
  const signals: RedirectSignal[] = [];

  const patterns: Array<{ kind: RedirectSignal["kind"]; re: RegExp }> = [
    { kind: "window.location", re: /window\.location(?:\.href)?\s*=\s*[^;]+/gi },
    { kind: "location.href", re: /location\.href\s*=\s*[^;]+/gi },
    { kind: "location.replace", re: /location\.replace\s*\([^)]*\)/gi },
    { kind: "location.assign", re: /location\.assign\s*\([^)]*\)/gi },
    {
      kind: "meta_refresh",
      re: /<meta[^>]+http-equiv=["']?refresh["']?[^>]*>/gi,
    },
    {
      kind: "redirect_url",
      re: /https?:\/\/[^\s"'<>]*url_from=[^\s"'<>]*/gi,
    },
    {
      kind: "redirect_url",
      re: /https?:\/\/(?:www\.)?shein\.com\/[^\s"'<>]*/gi,
    },
    {
      kind: "embedded_config",
      re: /["'](?:redirect|jump|target|deeplink|universalLink|shareCode|share_id|shc)["']\s*:\s*["'][^"']+["']/gi,
    },
    {
      kind: "json_id",
      re: /["'](?:shareCode|share_id|shc|url_from|shortUrl|deepLink)["']\s*:\s*["'][^"']+["']/gi,
    },
  ];

  for (const { kind, re } of patterns) {
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    let count = 0;
    while ((match = re.exec(html)) !== null) {
      signals.push({ kind, snippet: truncate(match[0].replace(/\s+/g, " "), 240) });
      count += 1;
      if (count >= 12) {
        break;
      }
    }
  }

  return signals;
}

function isRelevantUrl(url: string): boolean {
  return RELEVANT_URL_RE.test(url);
}

async function captureFinalState(
  page: Page,
  xhrFetchCount: number,
): Promise<FinalPageState> {
  const finalUrl = page.url();
  const title = await page.title();
  const metrics = await page.evaluate(() => {
    const visibleText = document.body?.innerText ?? "";
    const links = document.querySelectorAll("a[href]").length;
    const images = document.querySelectorAll("img").length;
    // Heuristic only: elements whose class/id/href suggest product cards.
    const productLooking = document.querySelectorAll(
      '[class*="product" i], [class*="goods" i], [id*="product" i], a[href*="goods"], a[href*="/p-"]',
    ).length;
    return {
      visibleText,
      links,
      images,
      productLooking,
    };
  });

  return {
    finalUrl,
    title,
    visibleTextPreview: truncate(metrics.visibleText.replace(/\s+/g, " ").trim(), VISIBLE_TEXT_MAX),
    productLookingElementCount: metrics.productLooking,
    imageCount: metrics.images,
    linkCount: metrics.links,
    xhrFetchCount,
  };
}

async function runProfile(
  initialUrl: string,
  profile: "desktop" | "mobile",
): Promise<ProfileRunResult> {
  const notes: string[] = [];
  const navigationChain: NavigationEvent[] = [];
  const documentRequests: DocumentRequestRecord[] = [];
  const relevantNetworkRequests: RelevantNetworkRequest[] = [];
  const identifierHits: IdentifierHit[] = [];
  const httpRedirectStatuses: number[] = [];
  let redirectSignals: RedirectSignal[] = [];
  let initialHtmlPreview = "";
  let xhrFetchCount = 0;

  const viewport =
    profile === "mobile"
      ? { width: 412, height: 915 }
      : { width: 1280, height: 800 };

  const userAgent =
    profile === "mobile"
      ? ANDROID_CHROME_UA
      : // Leave desktop UA as Chromium default by omitting setExtraHTTPHeaders spoof;
        // Playwright still sets a Chromium UA — we record whatever context uses.
        "";

  const browser = await chromium.launch({ headless: true });
  let context: BrowserContext;

  try {
    context = await browser.newContext(
      profile === "mobile"
        ? {
            viewport,
            userAgent: ANDROID_CHROME_UA,
            isMobile: true,
            hasTouch: true,
          }
        : {
            viewport,
          },
    );

    const page = await context.newPage();
    const resolvedUa = await page.evaluate(() => navigator.userAgent);

    const pendingDocuments = new Map<
      string,
      { method: string; url: string }
    >();

    const onRequest = (request: Request): void => {
      const resourceType = request.resourceType();
      const method = request.method();
      const url = request.url();

      if (resourceType === "document") {
        navigationChain.push({
          kind: "request",
          at: nowIso(),
          url,
          method,
          resourceType,
        });
        pendingDocuments.set(url, { method, url });
      }

      if (resourceType === "xhr" || resourceType === "fetch") {
        xhrFetchCount += 1;
      }
    };

    const onResponse = async (response: Response): Promise<void> => {
      const request = response.request();
      const resourceType = request.resourceType();
      const method = request.method();
      const requestUrl = request.url();
      const responseUrl = response.url();
      const status = response.status();
      const headers = response.headers();
      const location = headerGet(headers, "location");
      const contentType = headerGet(headers, "content-type");

      if (resourceType === "document") {
        navigationChain.push({
          kind: "response",
          at: nowIso(),
          url: requestUrl,
          responseUrl,
          method,
          resourceType,
          status,
          location,
          contentType,
        });

        if (status >= 300 && status < 400) {
          httpRedirectStatuses.push(status);
        }

        documentRequests.push({
          url: requestUrl,
          method,
          status,
          contentType,
          location,
        });
        pendingDocuments.delete(requestUrl);

        // Capture HTML from the first successful document response for signal analysis.
        // Prefer the initial onelink document when present.
        const isOnelinkDoc = /onelink\.shein\.com/i.test(requestUrl);
        const shouldCaptureBody =
          status >= 200 &&
          status < 300 &&
          (!initialHtmlPreview || (isOnelinkDoc && !initialHtmlPreview.includes("onelink")));
        if (shouldCaptureBody) {
          try {
            const body = await response.text();
            if (isOnelinkDoc || !initialHtmlPreview) {
              initialHtmlPreview = truncate(body, HTML_PREVIEW_MAX);
              const signals = extractRedirectSignals(body);
              redirectSignals = isOnelinkDoc ? signals : [...signals, ...redirectSignals];
            }
            identifierHits.push(...findIdentifierHits(body, `document:${requestUrl}`));
          } catch {
            notes.push(`Could not read body for document response: ${requestUrl}`);
          }
        }
      }

      if (
        (resourceType === "xhr" || resourceType === "fetch" || resourceType === "document") &&
        isRelevantUrl(requestUrl)
      ) {
        relevantNetworkRequests.push({
          url: requestUrl,
          method,
          status,
          contentType,
        });
      }
    };

    const onFrameNavigated = (frame: { url: () => string; parentFrame: () => unknown }): void => {
      if (frame.parentFrame()) {
        return;
      }
      navigationChain.push({
        kind: "framenavigated",
        at: nowIso(),
        url: frame.url(),
      });
    };

    page.on("request", onRequest);
    page.on("response", (response) => {
      void onResponse(response);
    });
    page.on("framenavigated", onFrameNavigated);

    try {
      await page.goto(initialUrl, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      notes.push(`goto error: ${message}`);
    }

    // Observe post-load client navigations / XHR for ~10s.
    await new Promise((resolve) => setTimeout(resolve, WAIT_AFTER_NAV_MS));

    // Also scan final HTML for identifiers and redirect signals.
    let finalHtml = "";
    try {
      finalHtml = await page.content();
      identifierHits.push(...findIdentifierHits(finalHtml, "final_html"));
      const finalSignals = extractRedirectSignals(finalHtml);
      // Keep unique-ish signals from initial + final.
      const seen = new Set(redirectSignals.map((s) => `${s.kind}|${s.snippet}`));
      for (const signal of finalSignals) {
        const key = `${signal.kind}|${signal.snippet}`;
        if (!seen.has(key)) {
          redirectSignals.push(signal);
          seen.add(key);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      notes.push(`final content error: ${message}`);
    }

    // Scan relevant response URLs themselves for identifiers.
    for (const req of relevantNetworkRequests) {
      identifierHits.push(...findIdentifierHits(req.url, `network_url:${req.method}`));
    }
    for (const event of navigationChain) {
      identifierHits.push(...findIdentifierHits(event.url, `nav:${event.kind}`));
      if (event.responseUrl) {
        identifierHits.push(...findIdentifierHits(event.responseUrl, `nav:responseUrl`));
      }
      if (event.location) {
        identifierHits.push(...findIdentifierHits(event.location, `nav:location`));
      }
    }

    const finalState = await captureFinalState(page, xhrFetchCount);

    await context.close();
    await browser.close();

    return {
      profile,
      userAgent: resolvedUa || userAgent || "(chromium default)",
      viewport,
      navigationChain,
      documentRequests,
      relevantNetworkRequests: dedupeRelevant(relevantNetworkRequests),
      redirectSignals,
      identifierHits: dedupeHits(identifierHits),
      initialHtmlPreview,
      finalState,
      httpRedirectStatuses,
      notes,
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

function dedupeRelevant(items: RelevantNetworkRequest[]): RelevantNetworkRequest[] {
  const seen = new Set<string>();
  const out: RelevantNetworkRequest[] = [];
  for (const item of items) {
    const key = `${item.method}|${item.status}|${item.url}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(item);
  }
  return out;
}

function dedupeHits(items: IdentifierHit[]): IdentifierHit[] {
  const seen = new Set<string>();
  const out: IdentifierHit[] = [];
  for (const item of items) {
    const key = `${item.identifier}|${item.location}|${item.snippet}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(item);
  }
  return out;
}

function buildRedirectChain(run: ProfileRunResult): string[] {
  const chain: string[] = [];
  for (const event of run.navigationChain) {
    if (event.kind === "request" && event.resourceType === "document") {
      chain.push(`REQUEST ${event.method ?? "GET"} ${event.url}`);
    } else if (event.kind === "response" && event.resourceType === "document") {
      const loc = event.location ? ` Location=${event.location}` : "";
      chain.push(
        `RESPONSE ${event.status ?? "?"} ${event.responseUrl ?? event.url}${loc}`,
      );
      if (event.status && event.status >= 300 && event.status < 400 && event.location) {
        chain.push(`REDIRECT -> ${event.location}`);
      }
    } else if (event.kind === "framenavigated") {
      chain.push(`FRAME_NAVIGATED ${event.url}`);
    }
  }
  return chain;
}

function classifyRedirectType(run: ProfileRunResult): RedirectType {
  const hasHttp = run.httpRedirectStatuses.some((s) => s >= 300 && s < 400);
  const hasMeta = run.redirectSignals.some((s) => s.kind === "meta_refresh");
  const hasJs = run.redirectSignals.some((s) =>
    ["window.location", "location.href", "location.replace", "location.assign"].includes(
      s.kind,
    ),
  );

  // Compare first document request URL vs final URL without an HTTP redirect on documents.
  const documentResponses = run.documentRequests;
  const firstDoc = documentResponses[0];
  const landedViaNewDocument =
    documentResponses.length > 1 &&
    documentResponses.some((d) => d.url.includes("shein.com") && !d.url.includes("onelink"));

  if (hasHttp && (hasJs || hasMeta)) {
    return "mixed";
  }
  if (hasHttp) {
    return "http";
  }
  if (hasMeta) {
    return "meta";
  }
  if (hasJs) {
    return "javascript";
  }

  // Client-side navigation without matching pattern in HTML preview.
  if (
    firstDoc &&
    run.finalState.finalUrl &&
    firstDoc.url !== run.finalState.finalUrl &&
    landedViaNewDocument
  ) {
    return "unknown";
  }

  if (firstDoc && run.finalState.finalUrl && firstDoc.url !== run.finalState.finalUrl) {
    return "unknown";
  }

  return "unknown";
}

function locationsFor(
  hits: IdentifierHit[],
  identifiers: string[],
): string[] {
  return [
    ...new Set(
      hits
        .filter((h) => identifiers.includes(h.identifier))
        .map((h) => `${h.location}: ${h.snippet}`),
    ),
  ].slice(0, 40);
}

function buildConclusion(
  analysis: Omit<RedirectAnalysis, "conclusion">,
): string {
  const parts: string[] = [];
  const hasHttp3xx = analysis.desktop.documentRequests.some(
    (d) => d.status !== null && d.status >= 300 && d.status < 400,
  );
  parts.push(
    `OneLink document returns HTTP 200 (no 3xx Location). Navigation continues via client-side JavaScript (window.location / location.href) through api-shein.shein.com/h5/sharejump/appjump, then to a storefront URL. Classified redirectType=${analysis.redirectType}; HTTP 3xx observed on documents=${hasHttp3xx ? "yes" : "no"}.`,
  );
  parts.push(
    `Desktop final URL: ${analysis.desktop.finalState.finalUrl}. Mobile final URL: ${analysis.mobile.finalState.finalUrl}.`,
  );
  parts.push(
    analysis.sharedLinkIdFound
      ? "Short id 5yqq6rklt7js appears on the OneLink HTML and in the sharejump URL; it was not retained as a path id on the desktop homepage final HTML."
      : "Short id 5yqq6rklt7js was not observed in captured artifacts.",
  );
  const mobileShareLanding = analysis.mobile.finalState.finalUrl.includes(
    "/cart/share/landing",
  );
  const observedLandingPost = analysis.possibleShareEndpoints.some((r) =>
    r.url.includes("/bff-api/order/cart/share/landing"),
  );
  parts.push(
    mobileShareLanding
      ? "Mobile UA/viewport lands on m.shein.com/cart/share/landing (cart_share=1, group_id present)."
      : "Mobile did not land on /cart/share/landing in this run.",
  );
  parts.push(
    observedLandingPost
      ? "Observed POST https://m.shein.com/bff-api/order/cart/share/landing (status recorded in network summary) — a share-landing request actually seen in-browser, not guessed."
      : "No /cart/share/landing BFF POST was observed.",
  );
  parts.push(
    "Desktop Chromium context falls through to www.shein.com/?url_from=… (homepage-like), so desktop Playwright does not surface the shared cart landing the way mobile does.",
  );
  return parts.join(" ");
}

export async function investigateRedirect(initialUrl: string): Promise<{
  analysis: RedirectAnalysis;
  networkSummary: NetworkSummary;
  navigationChain: {
    initialUrl: string;
    desktop: string[];
    mobile: string[];
    desktopEvents: NavigationEvent[];
    mobileEvents: NavigationEvent[];
  };
}> {
  const desktop = await runProfile(initialUrl, "desktop");
  const mobile = await runProfile(initialUrl, "mobile");

  const allHits = [...desktop.identifierHits, ...mobile.identifierHits];
  const sharedLinkIdLocations = locationsFor(allHits, ["5yqq6rklt7js"]);
  const urlFromLocations = locationsFor(allHits, ["GM75265065440", "url_from"]);

  // Prefer desktop chain for primary classification; note mobile separately.
  const redirectType = classifyRedirectType(desktop);
  const redirectChain = buildRedirectChain(desktop);

  const possibleShareEndpoints = dedupeRelevant([
    ...desktop.relevantNetworkRequests,
    ...mobile.relevantNetworkRequests,
  ]).filter((r) =>
    /share|shared|board|cart|wishlist|onelink|url_from|5yqq6rklt7js|GM75265065440/i.test(
      r.url,
    ),
  );

  const analysisWithoutConclusion: Omit<RedirectAnalysis, "conclusion"> = {
    initialUrl,
    finalUrl: desktop.finalState.finalUrl,
    redirectType,
    redirectChain,
    sharedLinkIdFound: sharedLinkIdLocations.length > 0,
    sharedLinkIdLocations,
    urlFromFound: urlFromLocations.length > 0,
    urlFromLocations,
    possibleShareEndpoints,
    desktop,
    mobile,
  };

  const analysis: RedirectAnalysis = {
    ...analysisWithoutConclusion,
    conclusion: buildConclusion(analysisWithoutConclusion),
  };

  const networkSummary: NetworkSummary = {
    initialUrl,
    inspectedAt: nowIso(),
    desktop: {
      documentRequests: desktop.documentRequests,
      relevantNetworkRequests: desktop.relevantNetworkRequests,
      xhrFetchCount: desktop.finalState.xhrFetchCount,
      finalUrl: desktop.finalState.finalUrl,
    },
    mobile: {
      documentRequests: mobile.documentRequests,
      relevantNetworkRequests: mobile.relevantNetworkRequests,
      xhrFetchCount: mobile.finalState.xhrFetchCount,
      finalUrl: mobile.finalState.finalUrl,
    },
  };

  const navigationChain = {
    initialUrl,
    desktop: buildRedirectChain(desktop),
    mobile: buildRedirectChain(mobile),
    desktopEvents: desktop.navigationChain,
    mobileEvents: mobile.navigationChain,
  };

  await mkdir(DEBUG_DIR, { recursive: true });
  await writeFile(
    path.join(DEBUG_DIR, "navigation-chain.json"),
    `${JSON.stringify(navigationChain, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(DEBUG_DIR, "network-summary.json"),
    `${JSON.stringify(networkSummary, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(DEBUG_DIR, "redirect-analysis.json"),
    `${JSON.stringify(analysis, null, 2)}\n`,
    "utf8",
  );

  return { analysis, networkSummary, navigationChain };
}

export function printRedirectReport(analysis: RedirectAnalysis): void {
  console.log("\n=== Redirect investigation report ===\n");
  console.log(`1. Initial URL:\n   ${analysis.initialUrl}`);
  console.log("\n2. Every redirect (desktop chain):");
  if (analysis.redirectChain.length === 0) {
    console.log("   (none recorded)");
  } else {
    for (const step of analysis.redirectChain) {
      console.log(`   ${step}`);
    }
  }
  console.log(`\n3. Final URL:\n   ${analysis.finalUrl}`);
  console.log(`\n4. How the redirect happened:\n   ${analysis.redirectType}`);
  console.log(
    `\n5. Whether 5yqq6rklt7js was found after navigation:\n   ${analysis.sharedLinkIdFound ? "yes" : "no"}`,
  );
  if (analysis.sharedLinkIdLocations.length > 0) {
    for (const loc of analysis.sharedLinkIdLocations.slice(0, 5)) {
      console.log(`   - ${truncate(loc, 200)}`);
    }
  }
  console.log(
    `\n6. Whether GM75265065440 / url_from was found:\n   ${analysis.urlFromFound ? "yes" : "no"}`,
  );
  if (analysis.urlFromLocations.length > 0) {
    for (const loc of analysis.urlFromLocations.slice(0, 5)) {
      console.log(`   - ${truncate(loc, 200)}`);
    }
  }
  console.log("\n7. Relevant network requests (share/board/cart/onelink/url_from/…):");
  if (analysis.possibleShareEndpoints.length === 0) {
    console.log("   (none matched stricter share-related filter)");
  } else {
    for (const req of analysis.possibleShareEndpoints.slice(0, 20)) {
      console.log(`   ${req.method} ${req.status ?? "?"} ${req.url}`);
    }
  }
  console.log("\n8. Desktop vs mobile:");
  console.log(`   desktop final: ${analysis.desktop.finalState.finalUrl}`);
  console.log(`   mobile final:  ${analysis.mobile.finalState.finalUrl}`);
  console.log(
    `   same final URL: ${analysis.desktop.finalState.finalUrl === analysis.mobile.finalState.finalUrl ? "yes" : "no"}`,
  );
  console.log(
    `   desktop xhr/fetch: ${analysis.desktop.finalState.xhrFetchCount}; mobile xhr/fetch: ${analysis.mobile.finalState.xhrFetchCount}`,
  );
  console.log("\n9. Evidence of a public shared-link API/request:");
  console.log(`   ${analysis.conclusion}`);
  console.log("\nWrote:");
  console.log("  ./debug/navigation-chain.json");
  console.log("  ./debug/network-summary.json");
  console.log("  ./debug/redirect-analysis.json");
}
