import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";
import { makeProduct } from "../test/fixtures";
import { createAppFetchMock, SAMPLE_CONTENT } from "../test/mockFetch";
import { calculateLandedCost } from "../services/pricing";
import { DEFAULT_TEST_CATEGORIES } from "../test/fixtures";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function importClassifyApprove(
  user: ReturnType<typeof userEvent.setup>,
  productName = "Elegant Women's Dress",
) {
  await user.type(
    screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
    "https://onelink.shein.com/47/example",
  );
  await user.click(screen.getByRole("button", { name: /import products/i }));
  expect(await screen.findByText(productName)).toBeInTheDocument();
  const card = await screen.findByTestId("product-card-1");
  await within(card).findByText(/Post ready/i);
  await user.click(within(card).getByRole("button", { name: /✓ Approve/i }));
}

describe("Dashboard page", () => {
  it("shows approved products and hides rejected from default dashboard", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock(undefined, [
          makeProduct({ id: "1", name: "Keep Me" }),
          makeProduct({ id: "2", name: "Reject Me" }),
        ]),
      ),
    );

    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));
    await screen.findByText("Keep Me");
    await screen.findByText("Reject Me");

    const keep = screen.getByTestId("product-card-1");
    const reject = screen.getByTestId("product-card-2");
    await within(keep).findByText(/Post ready/i);
    await within(reject).findByText(/Post ready/i);
    await user.click(within(keep).getByRole("button", { name: /✓ Approve/i }));
    await user.click(within(reject).getByRole("button", { name: /^Reject$/i }));

    await user.click(screen.getByRole("button", { name: /^Dashboard/i }));
    expect(screen.getByText("Keep Me")).toBeInTheDocument();
    expect(screen.queryByText("Reject Me")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Dashboard summary")).toHaveTextContent(
      "Approved",
    );
  });

  it("keeps published products visible with Published mark", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/telegram/publish")) {
              return new Response(
                JSON.stringify({ ok: true, messageId: 9, chatId: "-1" }),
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
    await user.click(
      within(dash).getByRole("button", { name: /Post Telegram/i }),
    );
    expect(
      await within(dash).findByText(/^Published ✓$/i),
    ).toBeInTheDocument();
    expect(within(dash).getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("Elegant Women's Dress")).toBeInTheDocument();
  });

  it("filters by category and search", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock(undefined, [
          makeProduct({
            id: "1",
            name: "Summer Dress",
            sku: "SUM-1",
          }),
          makeProduct({
            id: "2",
            name: "Winter Crop",
            sku: "WIN-2",
          }),
        ]),
      ),
    );

    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));
    await screen.findByText("Summer Dress");
    const card1 = screen.getByTestId("product-card-1");
    const card2 = screen.getByTestId("product-card-2");
    await within(card1).findByText(/Post ready/i);
    await within(card2).findByText(/Post ready/i);
    await user.click(within(card1).getByRole("button", { name: /✓ Approve/i }));
    await user.click(within(card2).getByRole("button", { name: /✓ Approve/i }));

    await user.click(screen.getByRole("button", { name: /^Dashboard/i }));
    const dash2 = screen.getByTestId("dashboard-card-2");
    await user.selectOptions(
      within(dash2).getByLabelText(/Final category for Winter Crop/i),
      "crop",
    );

    await user.selectOptions(
      screen.getByLabelText(/Filter by category/i),
      "dress",
    );
    expect(screen.getByText("Summer Dress")).toBeInTheDocument();
    expect(screen.queryByText("Winter Crop")).not.toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/Filter by category/i),
      "all",
    );
    await user.type(screen.getByLabelText(/Search products/i), "winter");
    expect(screen.getByText("Winter Crop")).toBeInTheDocument();
    expect(screen.queryByText("Summer Dress")).not.toBeInTheDocument();
  });

  it("Select All selects only visible filtered products", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock(undefined, [
          makeProduct({ id: "1", name: "Dress A", sku: "A" }),
          makeProduct({ id: "2", name: "Dress B", sku: "B" }),
          makeProduct({ id: "3", name: "Other Item", sku: "C" }),
        ]),
      ),
    );

    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));
    for (const id of ["1", "2", "3"]) {
      const card = await screen.findByTestId(`product-card-${id}`);
      await within(card).findByText(/Post ready/i);
      await user.click(
        within(card).getByRole("button", { name: /✓ Approve/i }),
      );
    }

    await user.click(screen.getByRole("button", { name: /^Dashboard/i }));
    const card3 = screen.getByTestId("dashboard-card-3");
    await user.selectOptions(
      within(card3).getByLabelText(/Final category for Other Item/i),
      "crop",
    );

    await user.selectOptions(
      screen.getByLabelText(/Filter by category/i),
      "dress",
    );
    await user.click(screen.getByLabelText(/Select all visible products/i));

    expect(
      within(screen.getByTestId("dashboard-card-1")).getByRole("checkbox"),
    ).toBeChecked();
    expect(
      within(screen.getByTestId("dashboard-card-2")).getByRole("checkbox"),
    ).toBeChecked();
    expect(screen.queryByTestId("dashboard-card-3")).not.toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/Filter by category/i),
      "all",
    );
    // selection pruned for newly visible crop item — card3 should be unchecked
    expect(
      within(screen.getByTestId("dashboard-card-3")).getByRole("checkbox"),
    ).not.toBeChecked();
  });

  it("final category change recalculates landed cost via pricing engine", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));
    render(<HomePage />);
    await importClassifyApprove(user);
    await user.click(screen.getByRole("button", { name: /^Dashboard/i }));

    const dash = screen.getByTestId("dashboard-card-1");
    const expected = calculateLandedCost(
      25,
      "crop",
      { shipmentMultiplier: 130 },
      DEFAULT_TEST_CATEGORIES,
    );
    await user.selectOptions(
      within(dash).getByLabelText(/Final category for Elegant Women's Dress/i),
      "crop",
    );
    expect(
      within(dash).getByText(`${expected!.toLocaleString("en-US")} ETB`),
    ).toBeInTheDocument();
  });

  it("editing content does not call Gemini; regenerate does", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(createAppFetchMock());
    vi.stubGlobal("fetch", fetchMock);

    render(<HomePage />);
    await importClassifyApprove(user);
    await user.click(screen.getByRole("button", { name: /^Dashboard/i }));
    const dash = screen.getByTestId("dashboard-card-1");

    const contentCallsBefore = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes("/api/generate-content"),
    ).length;

    await user.click(within(dash).getByRole("button", { name: /Edit caption/i }));
    const textarea = within(dash).getByLabelText(
      /Edit caption for Elegant Women's Dress/i,
    );
    await user.clear(textarea);
    await user.type(textarea, "Manual dashboard caption");
    await user.click(within(dash).getByRole("button", { name: /^Done$/i }));
    expect(screen.getByText("Manual dashboard caption")).toBeInTheDocument();

    const contentCallsAfterEdit = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes("/api/generate-content"),
    ).length;
    expect(contentCallsAfterEdit).toBe(contentCallsBefore);

    await user.click(within(dash).getByRole("button", { name: /Regenerate/i }));
    await within(dash).findByText(/@jeremyorder|Post ready|Generating/i);
    const contentCallsAfterRegen = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes("/api/generate-content"),
    ).length;
    expect(contentCallsAfterRegen).toBeGreaterThan(contentCallsAfterEdit);
    expect(SAMPLE_CONTENT.caption.length).toBeGreaterThan(0);
  });

  it("failed publish does not mark product published", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/telegram/publish")) {
              return new Response(
                JSON.stringify({
                  error: "Unable to post to Telegram. Please try again.",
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
      within(dash).getByRole("button", { name: /Post Telegram/i }),
    );
    expect(
      await within(dash).findByText(/Unable to post to Telegram/i),
    ).toBeInTheDocument();
    expect(
      within(dash).queryByText(/Published ✓/i),
    ).not.toBeInTheDocument();
    expect(
      within(dash).getByRole("button", { name: /Retry Telegram/i }),
    ).toBeInTheDocument();
  });

  it("publishes multiple selected products", async () => {
    const user = userEvent.setup();
    let publishCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock(
          [
            async (url) => {
              if (url.includes("/api/telegram/publish")) {
                publishCalls += 1;
                return new Response(
                  JSON.stringify({
                    ok: true,
                    messageId: publishCalls,
                    chatId: "-1",
                  }),
                  {
                    status: 200,
                    headers: { "Content-Type": "application/json" },
                  },
                );
              }
              return null;
            },
          ],
          [
            makeProduct({ id: "1", name: "Item One" }),
            makeProduct({ id: "2", name: "Item Two" }),
          ],
        ),
      ),
    );

    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));
    for (const id of ["1", "2"]) {
      const card = await screen.findByTestId(`product-card-${id}`);
      await within(card).findByText(/Post ready/i);
      await user.click(
        within(card).getByRole("button", { name: /✓ Approve/i }),
      );
    }

    await user.click(screen.getByRole("button", { name: /^Dashboard/i }));
    await user.click(screen.getByLabelText(/Select all visible products/i));
    await user.click(
      screen.getByRole("button", { name: /Publish Selected to Telegram \(2\)/i }),
    );

    expect(
      await within(screen.getByTestId("dashboard-card-1")).findByText(
        /Published ✓/i,
      ),
    ).toBeInTheDocument();
    expect(
      await within(screen.getByTestId("dashboard-card-2")).findByText(
        /Published ✓/i,
      ),
    ).toBeInTheDocument();
    expect(publishCalls).toBe(2);
  });
});
