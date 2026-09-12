import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";
import { createAppFetchMock } from "../test/mockFetch";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function importClassifyApprove(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
    "https://onelink.shein.com/47/example",
  );
  await user.click(screen.getByRole("button", { name: /import products/i }));
  const card = await screen.findByTestId("product-card-1");
  await within(card).findByText(/Post ready/i);
  await user.click(within(card).getByRole("button", { name: /✓ Approve/i }));
}

describe("Instagram publish UI", () => {
  it("shows Post Instagram for approved products and publishes successfully", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/platforms/status")) {
              return new Response(
                JSON.stringify({
                  telegram: { configured: true, status: "connected" },
                  instagram: { configured: true, status: "connected" },
                  tiktok: { configured: true, status: "manual_export" },
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            if (url.includes("/api/instagram/publish")) {
              return new Response(
                JSON.stringify({
                  ok: true,
                  mediaId: "ig-1",
                  imageCount: 1,
                  mode: "single",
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
    await importClassifyApprove(user);
    await user.click(screen.getByRole("button", { name: /^Dashboard/i }));

    const dash = await screen.findByTestId("dashboard-card-1");
    expect(
      within(dash).getByRole("button", { name: /Post Instagram/i }),
    ).toBeInTheDocument();
    expect(
      within(dash).getByRole("button", { name: /Post Telegram/i }),
    ).toBeInTheDocument();

    await user.click(
      within(dash).getByRole("button", { name: /Post Instagram/i }),
    );
    expect(
      await within(dash).findByText(/Published ✓/i),
    ).toBeInTheDocument();
    // Telegram remains available independently
    expect(
      within(dash).getByRole("button", { name: /Post Telegram/i }),
    ).toBeInTheDocument();
  });

  it("shows failure + retry for Instagram without breaking Telegram controls", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/platforms/status")) {
              return new Response(
                JSON.stringify({
                  telegram: { configured: true, status: "connected" },
                  instagram: { configured: true, status: "connected" },
                  tiktok: { configured: true, status: "manual_export" },
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            if (url.includes("/api/instagram/publish")) {
              return new Response(
                JSON.stringify({
                  error: "Unable to post to Instagram. Please try again.",
                  code: "api_error",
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
    await importClassifyApprove(user);
    await user.click(screen.getByRole("button", { name: /^Dashboard/i }));
    const dash = screen.getByTestId("dashboard-card-1");

    await user.click(
      within(dash).getByRole("button", { name: /Post Instagram/i }),
    );
    expect(
      await within(dash).findByText(/Unable to post to Instagram/i),
    ).toBeInTheDocument();
    expect(
      within(dash).getByRole("button", { name: /Retry Instagram/i }),
    ).toBeInTheDocument();
    expect(
      within(dash).getByRole("button", { name: /Post Telegram/i }),
    ).toBeInTheDocument();
  });
});
