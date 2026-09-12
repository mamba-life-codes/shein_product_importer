import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";
import { createAppFetchMock, SAMPLE_CONTENT } from "../test/mockFetch";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function importAndWaitForContent(
  user: ReturnType<typeof userEvent.setup>,
) {
  await user.type(
    screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
    "https://onelink.shein.com/47/example",
  );
  await user.click(screen.getByRole("button", { name: /import products/i }));
  await screen.findByText("Elegant Women's Dress");
  expect(await screen.findByText(/Post ready/i)).toBeInTheDocument();
}

describe("Social content UI", () => {
  it("auto-generates content after classification", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));

    render(<HomePage />);
    await importAndWaitForContent(user);
    expect(screen.getByText(/@jeremyorder/i)).toBeInTheDocument();
  });

  it("allows edit and regenerate while preserving category", async () => {
    const user = userEvent.setup();
    let contentCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/generate-content")) {
              contentCalls += 1;
              return new Response(
                JSON.stringify({
                  ...SAMPLE_CONTENT,
                  caption:
                    contentCalls === 1
                      ? SAMPLE_CONTENT.caption
                      : "✨ Regenerated caption ✨",
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            return null;
          },
        ]),
      ),
    );

    render(<HomePage />);
    await importAndWaitForContent(user);

    await user.click(screen.getByRole("button", { name: /^Edit$/i }));
    const textarea = screen.getByLabelText(
      /Edit caption for Elegant Women's Dress/i,
    );
    await user.clear(textarea);
    await user.type(textarea, "Human edited caption");
    await user.click(screen.getByRole("button", { name: /^Done$/i }));
    expect(screen.getByText("Human edited caption")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Regenerate/i }));
    expect(
      await screen.findByText("✨ Regenerated caption ✨"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Classified:/i)).toBeInTheDocument();
  });

  it("shows content generation failure with Retry", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/generate-content")) {
              return new Response(
                JSON.stringify({
                  error: "Unable to generate content. Please try again.",
                  code: "provider_error",
                }),
                { status: 502, headers: { "Content-Type": "application/json" } },
              );
            }
            return null;
          },
        ]),
      ),
    );

    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));
    expect(
      await screen.findByText("Content generation failed"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Retry$/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Edit manually/i }),
    ).toBeInTheDocument();
  });

  it("content payload never includes landed cost or source price", async () => {
    const user = userEvent.setup();
    let contentBody: unknown = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url, init) => {
            if (url.includes("/api/generate-content")) {
              contentBody = JSON.parse(String(init?.body));
              return new Response(JSON.stringify(SAMPLE_CONTENT), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              });
            }
            return null;
          },
        ]),
      ),
    );

    render(<HomePage />);
    await importAndWaitForContent(user);
    await waitFor(() => expect(contentBody).not.toBeNull());
    expect(contentBody).toMatchObject({
      product: {
        name: "Elegant Women's Dress",
        category: "Dress",
      },
    });
    expect(JSON.stringify(contentBody)).not.toMatch(/landedCost|calculatedPrice|salePrice|4150/);
  });
});
