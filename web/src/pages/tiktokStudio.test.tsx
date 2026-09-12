import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";
import { makeProduct } from "../test/fixtures";
import { createAppFetchMock } from "../test/mockFetch";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const sampleContent = {
  id: "tt-1",
  status: "draft" as const,
  format: "this_or_that" as const,
  productIds: ["1", "2"],
  products: [
    {
      id: "1",
      name: "Blue Dress",
      category: "Dress",
      sizes: [],
      colors: [],
      primaryImage: null,
      images: [],
    },
    {
      id: "2",
      name: "Red Dress",
      category: "Dress",
      sizes: [],
      colors: [],
      primaryImage: null,
      images: [],
    },
  ],
  concept: {
    format: "this_or_that" as const,
    hook: "Which one?",
    description: "Two styles",
    cta: "A or B?",
  },
  hook: "Which one?",
  description: "Two styles",
  cta: "A or B?",
  slides: [
    {
      id: "s1",
      imageUrl: "/api/tiktok/assets/tt-1/s1.png",
      headline: "Which one?",
      subheadline: "Two styles",
      role: "hook" as const,
    },
    {
      id: "s2",
      imageUrl: "/api/tiktok/assets/tt-1/s2.png",
      headline: "A",
      subheadline: "Blue Dress",
      role: "product" as const,
    },
  ],
  tone: "trendy" as const,
  exportedAt: null,
  postedAt: null,
  createdAt: "2026-08-28T00:00:00.000Z",
  updatedAt: "2026-08-28T00:00:00.000Z",
};

async function importApproveTwo(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
    "https://onelink.shein.com/47/example",
  );
  await user.click(screen.getByRole("button", { name: /import products/i }));
  for (const id of ["1", "2"]) {
    const card = await screen.findByTestId(`product-card-${id}`);
    await within(card).findByText(/Post ready/i);
    await user.click(within(card).getByRole("button", { name: /✓ Approve/i }));
  }
}

function makeSamplePlan(overrides?: Partial<{
  status: string;
  posts: Array<Record<string, unknown>>;
}>) {
  return {
    id: "plan-1",
    status: overrides?.status ?? "ready",
    requestedPostCount: 3,
    selectedProductIds: ["1", "2"],
    posts: overrides?.posts ?? [
      {
        id: "item-1",
        label: "Post 1",
        format: "this_or_that",
        productIds: ["1", "2"],
        hook: "Which one would you wear? 👀",
        reason: "Two contrasting dresses",
        preferredDay: null,
        status: "planned",
        generatedContentId: null,
        error: null,
      },
      {
        id: "item-2",
        label: "Post 2",
        format: "would_you_wear_it",
        productIds: ["1"],
        hook: "Would you wear it?",
        reason: "Hero look",
        preferredDay: null,
        status: "planned",
        generatedContentId: null,
        error: null,
      },
      {
        id: "item-3",
        label: "Post 3",
        format: "top_3",
        productIds: ["1", "2"],
        hook: "Top looks",
        reason: "Variety",
        preferredDay: null,
        status: "planned",
        generatedContentId: null,
        error: null,
      },
    ],
    aiProvider: "gemini",
    createdAt: "2026-08-28T00:00:00.000Z",
    updatedAt: "2026-08-28T00:00:00.000Z",
    archivedAt: null,
  };
}

function stubStudioFetch(options?: {
  library?: unknown[];
  onPatch?: (body: Record<string, unknown>) => unknown;
  trackCalls?: { generate: number; render: number; patch: number };
  plans?: unknown[];
  planPartialFail?: boolean;
}) {
  let library: unknown[] = options?.library ?? [];
  let plans: unknown[] = options?.plans ? [...options.plans] : [];
  let activePlan = (plans[0] as ReturnType<typeof makeSamplePlan> | undefined) ?? null;
  const track = options?.trackCalls;
  return vi.fn(
    createAppFetchMock(
      [
        async (url, init) => {
          if (
            (url.endsWith("/api/tiktok/plans") ||
              url.includes("/api/tiktok/plans?")) &&
            (!init?.method || init.method === "GET")
          ) {
            return new Response(
              JSON.stringify({ plans, aiProvider: "ollama" }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          if (
            /\/api\/tiktok\/plans\/[^/?]+$/.test(url) &&
            (!init?.method || init.method === "GET")
          ) {
            const id = url.split("/").pop() ?? "";
            const found =
              plans.find((p) => (p as { id: string }).id === id) ??
              activePlan ??
              makeSamplePlan();
            return new Response(
              JSON.stringify({ plan: found, aiProvider: "ollama" }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          if (url.endsWith("/api/tiktok/plans") && init?.method === "POST") {
            const body = JSON.parse(String(init.body ?? "{}")) as {
              productIds?: string[];
              requestedPostCount?: number;
            };
            activePlan = makeSamplePlan({
              posts: Array.from(
                { length: body.requestedPostCount ?? 3 },
                (_, i) => ({
                  id: `item-${i + 1}`,
                  label: `Post ${i + 1}`,
                  format: i === 0 ? "this_or_that" : "would_you_wear_it",
                  productIds: body.productIds?.slice(0, 2) ?? ["1", "2"],
                  hook: `Hook ${i + 1}`,
                  reason: `Reason ${i + 1}`,
                  preferredDay: null,
                  status: "planned",
                  generatedContentId: null,
                  error: null,
                }),
              ),
            });
            plans = [activePlan, ...plans.filter((p) => (p as { id: string }).id !== activePlan!.id)];
            return new Response(
              JSON.stringify({
                plan: activePlan,
                productLabels: { "1": "Blue Dress", "2": "Red Dress" },
                aiProvider: "ollama",
              }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          if (url.includes("/api/tiktok/plans/plan-1") && init?.method === "PATCH") {
            const body = JSON.parse(String(init.body ?? "{}")) as Record<
              string,
              unknown
            >;
            activePlan = {
              ...(activePlan ?? makeSamplePlan()),
              ...body,
              id: "plan-1",
              updatedAt: "2026-08-28T01:00:00.000Z",
              archivedAt:
                body.status === "archived"
                  ? "2026-08-28T01:00:00.000Z"
                  : (activePlan?.archivedAt ?? null),
            } as ReturnType<typeof makeSamplePlan>;
            plans = plans.map((p) =>
              (p as { id: string }).id === "plan-1" ? activePlan! : p,
            );
            return new Response(JSON.stringify({ plan: activePlan }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (url.includes("/api/tiktok/plans/plan-1") && init?.method === "DELETE") {
            plans = plans.filter((p) => (p as { id: string }).id !== "plan-1");
            activePlan = null;
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (
            url.includes("/api/tiktok/plans/plan-1/items/") &&
            url.includes("/generate") &&
            init?.method === "POST"
          ) {
            const itemId = url.split("/items/")[1]?.split("/")[0] ?? "item-1";
            const content = {
              ...sampleContent,
              id: `tt-from-${itemId}`,
              planId: "plan-1",
              planItemId: itemId,
            };
            library = [content, ...library];
            activePlan = {
              ...(activePlan ?? makeSamplePlan()),
              posts: (activePlan ?? makeSamplePlan()).posts.map((p) =>
                p.id === itemId
                  ? {
                      ...p,
                      status: "complete",
                      generatedContentId: content.id,
                      error: null,
                    }
                  : p,
              ),
            };
            plans = plans.map((p) =>
              (p as { id: string }).id === "plan-1" ? activePlan! : p,
            );
            return new Response(
              JSON.stringify({ plan: activePlan, content }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          if (
            url.includes("/api/tiktok/plans/plan-1/generate-all") &&
            init?.method === "POST"
          ) {
            const base = activePlan ?? makeSamplePlan();
            const posts = base.posts.map((p, index) => {
              if (options?.planPartialFail && index === 1) {
                return {
                  ...p,
                  status: "failed",
                  error: "Simulated failure",
                  generatedContentId: null,
                };
              }
              return {
                ...p,
                status: "complete",
                generatedContentId: `tt-batch-${p.id}`,
                error: null,
              };
            });
            activePlan = { ...base, posts, status: "ready" };
            plans = plans.map((p) =>
              (p as { id: string }).id === "plan-1" ? activePlan! : p,
            );
            const results = base.posts.map((original, index) => {
              const post = posts[index]!;
              return post.status === "complete"
                ? {
                    itemId: original.id,
                    ok: true as const,
                    contentId: String(post.generatedContentId),
                  }
                : {
                    itemId: original.id,
                    ok: false as const,
                    error: String(post.error ?? "failed"),
                  };
            });
            return new Response(
              JSON.stringify({ plan: activePlan, results }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          if (url.includes("/api/tiktok/content/usage")) {
            return new Response(
              JSON.stringify({
                warnings: [
                  {
                    productId: "1",
                    productName: "Blue Dress",
                    previousContentId: "old",
                    previousFormat: "top_3",
                    previousCreatedAt: "2026-08-20T00:00:00.000Z",
                    previousHook: "Top picks",
                  },
                ],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }
          if (url.includes("/api/tiktok/content/generate") && init?.method === "POST") {
            if (track) {
              track.generate += 1;
            }
            library = [sampleContent];
            return new Response(
              JSON.stringify({ content: sampleContent, usageWarnings: [] }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          if (
            url.includes("/api/tiktok/content/render") &&
            init?.method === "POST"
          ) {
            if (track) {
              track.render += 1;
            }
            return new Response(JSON.stringify({ content: sampleContent }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (
            url.includes("/api/tiktok/content") &&
            (!init?.method || init.method === "GET") &&
            !url.includes("/generate") &&
            !url.includes("/usage") &&
            !url.includes("export.zip")
          ) {
            return new Response(JSON.stringify({ contents: library }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (url.includes("/api/tiktok/content/tt-1") && init?.method === "PATCH") {
            if (track) {
              track.patch += 1;
            }
            const body = JSON.parse(String(init.body ?? "{}")) as Record<
              string,
              unknown
            >;
            if (body.regenerate) {
              if (track) {
                track.generate += 1;
              }
            }
            const updated = options?.onPatch
              ? options.onPatch(body)
              : {
                  ...sampleContent,
                  hook: (body.hook as string) ?? sampleContent.hook,
                  description:
                    (body.description as string) ?? sampleContent.description,
                  cta: (body.cta as string) ?? sampleContent.cta,
                  status: (body.status as string) ?? sampleContent.status,
                  slides:
                    (body.slides as typeof sampleContent.slides) ??
                    sampleContent.slides,
                };
            library = [updated];
            return new Response(JSON.stringify({ content: updated }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          if (url.includes("export.zip")) {
            const exported = {
              ...sampleContent,
              status: "exported",
              exportedAt: "2026-08-28T12:00:00.000Z",
            };
            library = [exported];
            return new Response(new Blob(["zip"]), {
              status: 200,
              headers: { "Content-Type": "application/zip" },
            });
          }
          if (url.includes("/api/tiktok/content/tt-1") && init?.method === "DELETE") {
            library = [];
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          return null;
        },
      ],
      [
        makeProduct({ id: "1", name: "Blue Dress" }),
        makeProduct({ id: "2", name: "Red Dress" }),
      ],
    ),
  );
}

describe("TikTok Studio UI", () => {
  it("loads studio, generates with AI, edits fields, and saves", async () => {
    const user = userEvent.setup();
    const track = { generate: 0, render: 0, patch: 0 };
    vi.stubGlobal("fetch", stubStudioFetch({ trackCalls: track }));

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));

    expect(await screen.findByTestId("tiktok-studio")).toBeInTheDocument();
    expect(screen.getByTestId("tiktok-empty-selection")).toBeInTheDocument();
    expect(screen.getByTestId("tiktok-empty-editor")).toBeInTheDocument();
    expect(screen.getByTestId("tiktok-generation-controls")).toBeInTheDocument();
    expect(screen.getByLabelText(/TikTok tone/i)).toHaveValue("trendy");
    expect(screen.getByLabelText(/TikTok content type/i)).toHaveDisplayValue(
      /Auto/i,
    );
    expect(
      screen.getByRole("button", { name: /Generate with AI/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByLabelText(/Blue Dress/i));
    await user.click(screen.getByLabelText(/Red Dress/i));
    expect(await screen.findByTestId("tiktok-usage-warning")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Generate with AI/i }));

    expect(await screen.findByTestId("tiktok-content-section")).toBeInTheDocument();
    expect(screen.getByTestId("tiktok-slides-section")).toBeInTheDocument();
    expect(screen.getByTestId("tiktok-slide-preview")).toBeInTheDocument();
    expect(screen.getByText(/Slides · 1 \/ 2/i)).toBeInTheDocument();
    expect(track.generate).toBe(1);

    expect(screen.getByLabelText(/Edit TikTok hook/i)).toHaveValue("Which one?");
    expect(screen.getByLabelText(/Edit TikTok description/i)).toHaveValue(
      "Two styles",
    );
    expect(screen.getByLabelText(/Edit TikTok CTA/i)).toHaveValue("A or B?");

    await user.click(screen.getByRole("button", { name: /Next slide/i }));
    expect(screen.getByText(/Slides · 2 \/ 2/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Edit slide headline/i)).toHaveValue("A");
    expect(screen.getByLabelText(/Edit marketing title/i)).toHaveValue(
      "Blue Dress",
    );

    await user.clear(screen.getByLabelText(/Edit marketing title/i));
    await user.type(
      screen.getByLabelText(/Edit marketing title/i),
      "Elegant Blue Dress",
    );

    const generateBeforeSave = track.generate;
    await user.clear(screen.getByLabelText(/Edit TikTok hook/i));
    await user.type(screen.getByLabelText(/Edit TikTok hook/i), "Edited hook");
    await user.click(screen.getByTestId("tiktok-save"));
    expect(await screen.findByDisplayValue("Edited hook")).toBeInTheDocument();
    expect(track.generate).toBe(generateBeforeSave);
  });

  it("filters library by status, format, and search", async () => {
    const user = userEvent.setup();
    const readyItem = {
      ...sampleContent,
      id: "tt-2",
      status: "ready",
      format: "single_product_showcase",
      hook: "Showcase vibes",
      productIds: ["1"],
      products: sampleContent.products.slice(0, 1),
    };
    vi.stubGlobal(
      "fetch",
      stubStudioFetch({ library: [sampleContent, readyItem] }),
    );

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));

    expect(await screen.findByTestId("tiktok-library")).toBeInTheDocument();
    expect(screen.getByTestId("tiktok-library-tt-1")).toBeInTheDocument();
    expect(screen.getByTestId("tiktok-library-tt-2")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Filter by status/i), "ready");
    expect(screen.queryByTestId("tiktok-library-tt-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("tiktok-library-tt-2")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Filter by status/i), "all");
    await user.selectOptions(
      screen.getByLabelText(/Filter by format/i),
      "this_or_that",
    );
    expect(screen.getByTestId("tiktok-library-tt-1")).toBeInTheDocument();
    expect(screen.queryByTestId("tiktok-library-tt-2")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Filter by format/i), "all");
    await user.type(screen.getByLabelText(/Search TikTok content/i), "Showcase");
    expect(screen.getByTestId("tiktok-library-tt-2")).toBeInTheDocument();
    expect(screen.queryByTestId("tiktok-library-tt-1")).not.toBeInTheDocument();
  });

  it("supports open/edit, mark posted, archive and delete confirmation", async () => {
    const user = userEvent.setup();
    const exported = {
      ...sampleContent,
      status: "exported",
      exportedAt: "2026-08-28T12:00:00.000Z",
    };
    vi.stubGlobal(
      "fetch",
      stubStudioFetch({
        library: [exported],
        onPatch: (body) => ({
          ...exported,
          ...sampleContent,
          status: (body.status as string) ?? exported.status,
          postedAt:
            body.status === "posted" ? "2026-08-28T13:00:00.000Z" : null,
          hook: (body.hook as string) ?? exported.hook,
          exportedAt: exported.exportedAt,
        }),
      }),
    );

    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:zip"),
      revokeObjectURL: vi.fn(),
    });

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));

    const card = await screen.findByTestId("tiktok-library-tt-1");
    await user.click(within(card).getByRole("button", { name: /^Edit$/i }));

    const hookField = await screen.findByLabelText(/Edit TikTok hook/i);
    expect(hookField).toHaveValue("Which one?");
    expect(screen.getByTestId("tiktok-active-status")).toHaveTextContent(
      /exported/i,
    );

    await user.click(
      screen.getByRole("button", { name: /What do statuses mean/i }),
    );
    expect(screen.getByTestId("tiktok-status-help")).toBeInTheDocument();

    await user.click(
      within(card).getByRole("button", { name: /Mark as Posted/i }),
    );
    expect(
      await within(await screen.findByTestId("tiktok-library-tt-1")).findByText(
        /^posted$/i,
      ),
    ).toBeInTheDocument();

    const cardAfterPost = screen.getByTestId("tiktok-library-tt-1");
    await user.click(
      within(cardAfterPost).getByRole("button", {
        name: /More actions for/i,
      }),
    );
    await user.click(screen.getByRole("menuitem", { name: /^Archive$/i }));
    expect(
      screen.getByTestId("tiktok-confirm-archive-tt-1"),
    ).toBeInTheDocument();
    await user.click(screen.getByTestId("tiktok-confirm-archive-tt-1"));

    const cardAfterArchive = await screen.findByTestId("tiktok-library-tt-1");
    await user.click(
      within(cardAfterArchive).getByRole("button", {
        name: /More actions for/i,
      }),
    );
    await user.click(screen.getByRole("menuitem", { name: /^Delete$/i }));
    expect(
      screen.getByTestId("tiktok-confirm-delete-tt-1"),
    ).toBeInTheDocument();
    await user.click(screen.getByTestId("tiktok-confirm-delete-tt-1"));
    expect(screen.queryByTestId("tiktok-library-tt-1")).not.toBeInTheDocument();
  });

  it("confirms regenerate when content was manually edited and does not call AI on preview/save", async () => {
    const user = userEvent.setup();
    const track = { generate: 0, render: 0, patch: 0 };
    vi.stubGlobal("fetch", stubStudioFetch({ trackCalls: track }));
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:zip"),
      revokeObjectURL: vi.fn(),
    });

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));

    await user.click(screen.getByLabelText(/Blue Dress/i));
    await user.click(screen.getByLabelText(/Red Dress/i));
    await user.click(screen.getByRole("button", { name: /Generate with AI/i }));
    expect(await screen.findByTestId("tiktok-slide-preview")).toBeInTheDocument();
    expect(track.generate).toBe(1);

    await user.clear(screen.getByLabelText(/Edit TikTok hook/i));
    await user.type(screen.getByLabelText(/Edit TikTok hook/i), "Manual hook");

    await user.click(screen.getByTestId("tiktok-regenerate-ai"));
    expect(
      await screen.findByTestId("tiktok-regenerate-confirm"),
    ).toBeInTheDocument();
    expect(track.generate).toBe(1);

    await user.click(
      within(screen.getByTestId("tiktok-regenerate-confirm")).getByRole(
        "button",
        { name: /^Cancel$/i },
      ),
    );
    expect(
      screen.queryByTestId("tiktok-regenerate-confirm"),
    ).not.toBeInTheDocument();

    const generateBeforePreview = track.generate;
    await user.click(screen.getByTestId("tiktok-update-preview"));
    expect(await screen.findByTestId("tiktok-slide-preview")).toBeInTheDocument();
    expect(track.render).toBeGreaterThan(0);
    expect(track.generate).toBe(generateBeforePreview);

    await user.click(
      within(screen.getByTestId("tiktok-editor-actions")).getByRole("button", {
        name: /Download ZIP/i,
      }),
    );
    expect(track.generate).toBe(generateBeforePreview);
  });

  it("shows missing preview empty state with Update Preview action", async () => {
    const user = userEvent.setup();
    const noPreview = {
      ...sampleContent,
      slides: sampleContent.slides.map((s) => ({ ...s, imageUrl: null })),
    };
    vi.stubGlobal(
      "fetch",
      stubStudioFetch({
        library: [noPreview],
        onPatch: () => noPreview,
      }),
    );

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));

    const card = await screen.findByTestId("tiktok-library-tt-1");
    await user.click(within(card).getByRole("button", { name: /^Open$/i }));

    expect(await screen.findByTestId("tiktok-preview-missing")).toBeInTheDocument();
    expect(
      screen.getByText(/Preview not generated yet/i),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("tiktok-preview-missing")).getByRole("button", {
        name: /Update Preview/i,
      }),
    ).toBeInTheDocument();
  });
});

describe("V0.14 TikTok Content Planner UI", () => {
  it("opens planner, selects products, creates plan, and shows cards", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", stubStudioFetch());

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));
    await user.click(screen.getByRole("tab", { name: /Content Planner/i }));

    expect(await screen.findByTestId("tiktok-planner")).toBeInTheDocument();
    expect(screen.getByTestId("tiktok-planner")).toHaveTextContent(/AI:/i);

    await user.click(screen.getByRole("button", { name: /^Select all$/i }));
    expect(
      await screen.findByTestId("tiktok-planner-usage-warning"),
    ).toBeInTheDocument();
    expect(screen.getByText(/This product was used recently/i)).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/Requested post count/i),
      "4",
    );
    expect(screen.getByTestId("tiktok-create-plan")).not.toBeDisabled();
    await user.click(screen.getByTestId("tiktok-create-plan"));

    expect(await screen.findByTestId("tiktok-plan-cards")).toBeInTheDocument();
    expect(screen.getByText("Post 1")).toBeInTheDocument();
    expect(screen.getByText("Post 4")).toBeInTheDocument();
    expect(screen.getByText(/Hook 1/i)).toBeInTheDocument();
  });

  it("edits and removes a plan item without regenerating the whole plan", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      stubStudioFetch({ plans: [makeSamplePlan()] }),
    );

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));
    await user.click(screen.getByRole("tab", { name: /Content Planner/i }));

    await user.click(
      within(screen.getByTestId("tiktok-plans-library")).getByRole("button", {
        name: /^Open$/i,
      }),
    );
    expect(await screen.findByTestId("tiktok-plan-cards")).toBeInTheDocument();

    const item1 = screen.getByTestId("tiktok-plan-item-item-1");
    await user.click(within(item1).getByRole("button", { name: /^Edit$/i }));
    const hook = screen.getByLabelText(/Edit hook for Post 1/i);
    await user.clear(hook);
    await user.type(hook, "Edited hook");
    await user.tab();

    expect(await screen.findByText(/Edited hook/i)).toBeInTheDocument();

    await user.click(
      within(screen.getByTestId("tiktok-plan-item-item-3")).getByRole(
        "button",
        { name: /^Remove$/i },
      ),
    );
    expect(
      screen.queryByTestId("tiktok-plan-item-item-3"),
    ).not.toBeInTheDocument();
  });

  it("generates a single planned post into the existing editor", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      stubStudioFetch({ plans: [makeSamplePlan()] }),
    );

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));
    await user.click(screen.getByRole("tab", { name: /Content Planner/i }));
    await user.click(
      within(screen.getByTestId("tiktok-plans-library")).getByRole("button", {
        name: /^Open$/i,
      }),
    );

    await user.click(
      within(screen.getByTestId("tiktok-plan-item-item-1")).getByRole(
        "button",
        { name: /Generate Post/i },
      ),
    );

    expect(await screen.findByTestId("tiktok-slide-preview")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Content Library/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByLabelText(/Edit TikTok hook/i)).toBeInTheDocument();
  });

  it("supports Generate All with partial failures and retry", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      stubStudioFetch({
        plans: [makeSamplePlan()],
        planPartialFail: true,
      }),
    );

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));
    await user.click(screen.getByRole("tab", { name: /Content Planner/i }));
    await user.click(
      within(screen.getByTestId("tiktok-plans-library")).getByRole("button", {
        name: /^Open$/i,
      }),
    );

    await user.click(screen.getByTestId("tiktok-generate-all"));
    expect(await screen.findByText(/post\(s\) failed/i)).toBeInTheDocument();
    expect(
      within(screen.getByTestId("tiktok-plan-item-item-2")).getByText(
        /Status: failed/i,
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("tiktok-plan-item-item-1")).getByText(
        /Status: complete/i,
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("tiktok-plan-item-item-2")).getByRole(
        "button",
        { name: /^Retry$/i },
      ),
    ).toBeInTheDocument();
  });

  it("archives and confirms delete for content plans", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      stubStudioFetch({ plans: [makeSamplePlan()] }),
    );

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));
    await user.click(screen.getByRole("tab", { name: /Content Planner/i }));

    const row = await screen.findByTestId("tiktok-plan-row-plan-1");
    await user.click(within(row).getByRole("button", { name: /^Archive$/i }));
    expect(await within(row).findByText(/archived/i)).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: /^Delete$/i }));
    await user.click(
      screen.getByTestId("tiktok-confirm-delete-plan-plan-1"),
    );
    expect(
      screen.queryByTestId("tiktok-plan-row-plan-1"),
    ).not.toBeInTheDocument();
  });

  it("keeps the existing Content Library single-post workflow available", async () => {
    const user = userEvent.setup();
    const track = { generate: 0, render: 0, patch: 0 };
    vi.stubGlobal("fetch", stubStudioFetch({ trackCalls: track }));

    render(<HomePage />);
    await importApproveTwo(user);
    await user.click(screen.getByRole("button", { name: /TikTok Studio/i }));

    expect(screen.getByRole("tab", { name: /Content Library/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Content Planner/i })).toBeInTheDocument();

    await user.click(screen.getByLabelText(/Blue Dress/i));
    await user.click(screen.getByLabelText(/Red Dress/i));
    await user.click(screen.getByRole("button", { name: /Generate with AI/i }));
    expect(await screen.findByTestId("tiktok-slide-preview")).toBeInTheDocument();
    expect(track.generate).toBe(1);
  });
});
