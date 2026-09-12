import { DEFAULT_TEST_SETTINGS, makeProduct } from "./fixtures";

const SAMPLE_CONTENT = {
  title: "Elegant Women's Dress",
  body: "Elegant and effortlessly stylish for a chic everyday look ✨",
  caption: [
    "Type: 👗💥",
    "",
    "Elegant and effortlessly stylish for a chic everyday look ✨",
    "",
    "👉 Available on hand",
    "",
    "🏷 ON SALE 🔥",
    "✨ Premium Quality",
    "",
    "📏 Sizes: S, M, L",
    "🎨 Colors: Blue, Red",
    "",
    "📩 Order: @jeremyorder",
    "📞 0912106382 or 14188966",
    "",
    "✨ Unleash your inner sparkle ✨",
  ].join("\n"),
};

type FetchHandler = (
  url: string,
  init?: RequestInit,
) =>
  | Promise<Response | null | undefined>
  | Response
  | null
  | undefined;


/**
 * Builds a fetch mock that handles settings + import + auto classify/content.
 */
export function createAppFetchMock(
  handlers: FetchHandler[] = [],
  products = [makeProduct()],
) {
  const productState = new Map<
    string,
    Record<string, unknown> & { id: string }
  >();

  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    for (const handler of handlers) {
      const handled = await handler(url, init);
      if (handled) {
        return handled;
      }
    }

    if (url.includes("/api/settings") && (!init?.method || init.method === "GET")) {
      return new Response(JSON.stringify(DEFAULT_TEST_SETTINGS), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes("/api/health") && (!init?.method || init.method === "GET")) {
      return new Response(
        JSON.stringify({
          ok: true,
          persistence: "memory",
          aiProvider: "gemini",
          aiModel: "gemini-3.6-flash",
          instagramConfigured: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (
      url.includes("/api/instagram/status") &&
      (!init?.method || init.method === "GET")
    ) {
      return new Response(
        JSON.stringify({
          configured: false,
          status: "not_connected",
          businessAccountIdHint: null,
          note: "Instagram credentials are configured via server environment variables only.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (
      url.includes("/api/platforms/status") &&
      (!init?.method || init.method === "GET")
    ) {
      return new Response(
        JSON.stringify({
          telegram: { configured: true, status: "connected" },
          instagram: { configured: false, status: "not_connected" },
          tiktok: {
            configured: true,
            status: "manual_export",
            note: "TikTok uses Studio → ZIP → manual post.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (
      url.includes("/api/tiktok/formats") &&
      (!init?.method || init.method === "GET")
    ) {
      return new Response(
        JSON.stringify({
          formats: [
            {
              id: "this_or_that",
              displayName: "This or That",
              description: "Two products",
              minProducts: 2,
              maxProducts: 2,
            },
            {
              id: "single_product_showcase",
              displayName: "Single Product Showcase",
              description: "One product",
              minProducts: 1,
              maxProducts: 1,
            },
            {
              id: "top_3",
              displayName: "Top 3",
              description: "Three products",
              minProducts: 3,
              maxProducts: 3,
            },
            {
              id: "would_you_wear_it",
              displayName: "Would You Wear It?",
              description: "One product",
              minProducts: 1,
              maxProducts: 1,
            },
          ],
          tones: ["elegant", "casual", "trendy", "bold", "minimal"],
          defaultTone: "trendy",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (
      (url.endsWith("/api/tiktok/plans") || url.includes("/api/tiktok/plans?")) &&
      (!init?.method || init.method === "GET")
    ) {
      return new Response(
        JSON.stringify({ plans: [], aiProvider: "gemini" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    if (
      (url.endsWith("/api/tiktok/content") ||
        url.includes("/api/tiktok/content?")) &&
      (!init?.method || init.method === "GET")
    ) {
      return new Response(JSON.stringify({ contents: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (
      (url.endsWith("/api/products") || url.includes("/api/products?")) &&
      (!init?.method || init.method === "GET")
    ) {
      return new Response(
        JSON.stringify({ products: [...productState.values()] }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    if (url.includes("/api/products/") && init?.method === "PATCH") {
      const body = init.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : {};
      const id = decodeURIComponent(
        url.split("/api/products/")[1]?.split("?")[0] ?? "unknown",
      );
      const previous =
        productState.get(id) ??
        products.find((p) => p.id === id) ??
        makeProduct({ id });
      const merged = {
        ...previous,
        ...body,
        id,
        approvalStatus:
          (body.approvalStatus as string | undefined) ??
          (previous as { approvalStatus?: string }).approvalStatus ??
          "pending",
        reviewStatus:
          (body.approvalStatus as string | undefined) ??
          (previous as { approvalStatus?: string }).approvalStatus ??
          "pending",
        published:
          typeof body.published === "boolean"
            ? body.published
            : Boolean((previous as { published?: boolean }).published),
        postingStatus:
          (body.postingStatus as string | undefined) ??
          (previous as { postingStatus?: string }).postingStatus ??
          "not_posted",
        instagramPublished:
          typeof body.instagramPublished === "boolean"
            ? body.instagramPublished
            : Boolean(
                (previous as { instagramPublished?: boolean }).instagramPublished,
              ),
        instagramPostingStatus:
          (body.instagramPostingStatus as string | undefined) ??
          (previous as { instagramPostingStatus?: string })
            .instagramPostingStatus ??
          "idle",
        socialContent:
          body.socialContent !== undefined
            ? body.socialContent
            : ((previous as { socialContent?: unknown }).socialContent ?? null),
      };
      productState.set(id, merged as typeof previous);
      return new Response(JSON.stringify({ product: merged }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes("/api/import")) {
      for (const product of products) {
        productState.set(product.id, { ...product });
      }
      return new Response(
        JSON.stringify({
          source: "shein",
          sourceUrl: "https://example.test",
          extractedAt: new Date().toISOString(),
          totalProducts: products.length,
          availableProducts: products.length,
          unavailableProducts: 0,
          products,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url.includes("/api/classify")) {
      return new Response(
        JSON.stringify({
          category: "dress",
          confidence: 0.96,
          reason: "Looks like a dress.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url.includes("/api/generate-content")) {
      return new Response(JSON.stringify(SAMPLE_CONTENT), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error(`Unexpected fetch: ${url}`);
  };
}

export { SAMPLE_CONTENT };
