import type { CartShareRawResponse } from "../types/Product.js";

const ANDROID_CHROME_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

const CART_SHARE_BFF =
  "https://m.shein.com/bff-api/order/cart/share/landing?_ver=1.1.8&_lang=en";

export class SheinClientError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "SheinClientError";
    this.code = code;
  }
}

export type SheinClientFetchResult = {
  sourceUrl: string;
  finalUrl: string;
  status: number;
  raw: CartShareRawResponse;
};

type CartShareParams = {
  groupId: string;
  localCountry: string;
  shc?: string;
  urlFrom?: string;
  landingUrl: string;
};

export function validateSharedSheinUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SheinClientError("invalid_url", `Not a valid URL: ${raw}`);
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SheinClientError(
      "invalid_url",
      "URL must use http or https.",
    );
  }

  const host = url.hostname.toLowerCase();
  if (!host.includes("shein")) {
    throw new SheinClientError(
      "unsupported_url",
      `Hostname "${host}" does not look like a SHEIN URL.`,
    );
  }

  return url;
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function buildLandingUrl(params: {
  groupId: string;
  localCountry: string;
  shc?: string;
  urlFrom?: string;
}): string {
  const landing = new URL("https://m.shein.com/cart/share/landing");
  landing.searchParams.set("group_id", params.groupId);
  landing.searchParams.set("local_country", params.localCountry);
  landing.searchParams.set("cart_share", "1");
  if (params.shc) {
    landing.searchParams.set("shc", params.shc);
  }
  if (params.urlFrom) {
    landing.searchParams.set("url_from", params.urlFrom);
  }
  return landing.toString();
}

function paramsFromLandingUrl(url: URL): CartShareParams | null {
  if (!/\/cart\/share\/landing/i.test(url.pathname)) {
    return null;
  }
  const groupId = url.searchParams.get("group_id");
  if (!groupId) {
    return null;
  }
  return {
    groupId,
    localCountry: url.searchParams.get("local_country") || "OTHER",
    shc: url.searchParams.get("shc") || undefined,
    urlFrom: url.searchParams.get("url_from") || undefined,
    landingUrl: url.toString(),
  };
}

function paramsFromOneLinkHtml(html: string): CartShareParams | null {
  const deeplinkMatch =
    html.match(/id=["']deeplink["']\s+value=["']([^"']+)["']/i) ??
    html.match(/value=["']([^"']+)["']\s+id=["']deeplink["']/i);
  if (!deeplinkMatch?.[1]) {
    return null;
  }

  try {
    const deeplink = decodeHtmlEntities(deeplinkMatch[1]);
    const deeplinkUrl = new URL(deeplink);
    const dataParam = deeplinkUrl.searchParams.get("data");
    if (!dataParam) {
      return null;
    }
    const parsed = JSON.parse(dataParam) as Record<string, unknown>;
    const groupId = parsed.group_id;
    if (groupId === undefined || groupId === null || groupId === "") {
      return null;
    }

    // Wishlist/board shares are not supported by this cart importer.
    if (
      parsed.cart_share !== "1" &&
      parsed.cart_share !== 1 &&
      !String(deeplink).includes("share_receiver")
    ) {
      // still allow if cart_share present below
    }
    if (parsed.cart_share !== "1" && parsed.cart_share !== 1) {
      // Could be board/wishlist deeplink — reject clearly later.
      if (!parsed.group_id) {
        return null;
      }
      // Board shares use huge group ids / wishlist tokens; cart shares use numeric group_id.
      // Keep parsing and let caller decide based on cart_share flag.
    }

    const localCountry =
      typeof parsed.local_country === "string" && parsed.local_country
        ? parsed.local_country
        : "OTHER";
    const shc =
      typeof parsed.shc === "string" ? parsed.shc : undefined;
    const urlFrom =
      typeof parsed.url_from === "string" ? parsed.url_from : undefined;
    const groupIdStr = String(groupId);

    if (parsed.cart_share !== "1" && parsed.cart_share !== 1) {
      throw new SheinClientError(
        "unsupported_share_type",
        "This looks like a SHEIN wishlist/board share. Only shared-cart links are supported right now.",
      );
    }

    return {
      groupId: groupIdStr,
      localCountry,
      shc,
      urlFrom,
      landingUrl: buildLandingUrl({
        groupId: groupIdStr,
        localCountry,
        shc,
        urlFrom,
      }),
    };
  } catch (error) {
    if (error instanceof SheinClientError) {
      throw error;
    }
    return null;
  }
}

class CookieJar {
  private readonly cookies = new Map<string, string>();

  storeFromResponse(response: Response): void {
    const setCookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      const idx = pair.indexOf("=");
      if (idx > 0) {
        this.cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
      }
    }
  }

  header(): string {
    return [...this.cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}

const FETCH_RETRY_ATTEMPTS = 3;
const FETCH_RETRY_DELAY_MS = 400;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const message = error.message.toLowerCase();
  return (
    message.includes("fetch failed") ||
    message.includes("network") ||
    message.includes("timeout") ||
    message.includes("econnreset") ||
    message.includes("enotfound") ||
    message.includes("econnrefused") ||
    message.includes("und_err")
  );
}

async function fetchWithRetry(
  input: string,
  init?: RequestInit,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= FETCH_RETRY_ATTEMPTS; attempt++) {
    try {
      return await fetch(input, init);
    } catch (error) {
      lastError = error;
      if (
        attempt >= FETCH_RETRY_ATTEMPTS ||
        !isRetryableNetworkError(error)
      ) {
        throw error;
      }
      await sleep(FETCH_RETRY_DELAY_MS * attempt);
    }
  }
  throw lastError;
}

/**
 * Resolve a public shared-cart OneLink / landing URL into cart-share params.
 */
export async function resolveCartShareParams(
  sharedUrl: string,
): Promise<CartShareParams> {
  const validated = validateSharedSheinUrl(sharedUrl);

  const fromLanding = paramsFromLandingUrl(validated);
  if (fromLanding) {
    return fromLanding;
  }

  let html: string;
  try {
    const response = await fetchWithRetry(validated.toString(), {
      redirect: "follow",
      headers: {
        "User-Agent": ANDROID_CHROME_UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en",
      },
    });
    if (!response.ok) {
      throw new SheinClientError(
        "navigation_failure",
        `Failed to open shared URL (HTTP ${response.status}).`,
      );
    }
    html = await response.text();
  } catch (error) {
    if (error instanceof SheinClientError) {
      throw error;
    }
    throw new SheinClientError(
      "navigation_failure",
      `Failed to open shared URL: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const fromHtml = paramsFromOneLinkHtml(html);
  if (!fromHtml) {
    throw new SheinClientError(
      "cart_share_not_observed",
      "Could not resolve a SHEIN shared-cart link from this URL.",
    );
  }
  return fromHtml;
}

/**
 * Fetches shared-cart JSON via the public cart-share BFF.
 * Uses HTTP (not Playwright) because headless Chromium is often served a
 * bot-blocked empty shell while `m.shein.com` BFF still works with normal fetch.
 */
export class SheinClient {
  async fetchCartShareResponse(
    sharedUrl: string,
  ): Promise<SheinClientFetchResult> {
    const validated = validateSharedSheinUrl(sharedUrl);
    const params = await resolveCartShareParams(validated.toString());
    const jar = new CookieJar();

    let landingResponse: Response;
    try {
      landingResponse = await fetchWithRetry(params.landingUrl, {
        redirect: "follow",
        headers: {
          "User-Agent": ANDROID_CHROME_UA,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "en",
        },
      });
    } catch (error) {
      throw new SheinClientError(
        "navigation_failure",
        `Failed to open cart landing: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    jar.storeFromResponse(landingResponse);
    if (!landingResponse.ok) {
      throw new SheinClientError(
        "http_error",
        `Cart landing returned HTTP ${landingResponse.status}.`,
      );
    }
    // Consume body so the connection can close cleanly.
    await landingResponse.arrayBuffer().catch(() => undefined);

    let bffResponse: Response;
    try {
      bffResponse = await fetchWithRetry(CART_SHARE_BFF, {
        method: "POST",
        headers: {
          "User-Agent": ANDROID_CHROME_UA,
          Accept: "application/json, text/plain, */*",
          "Content-Type": "application/json",
          Origin: "https://m.shein.com",
          Referer: params.landingUrl,
          Cookie: jar.header(),
        },
        body: JSON.stringify({
          groupId: params.groupId,
          localCountry: params.localCountry,
          userLocalSizeCountry: "",
        }),
      });
    } catch (error) {
      throw new SheinClientError(
        "cart_share_not_observed",
        `Could not reach cart-share API: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    jar.storeFromResponse(bffResponse);
    const status = bffResponse.status;
    const bodyText = await bffResponse.text();

    if (status < 200 || status >= 300) {
      throw new SheinClientError(
        "http_error",
        `Cart-share endpoint returned HTTP ${status}.`,
      );
    }

    let raw: CartShareRawResponse;
    try {
      raw = JSON.parse(bodyText) as CartShareRawResponse;
    } catch (error) {
      throw new SheinClientError(
        "malformed_json",
        `Cart-share response is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return {
      sourceUrl: validated.toString(),
      finalUrl: params.landingUrl,
      status,
      raw,
    };
  }
}
