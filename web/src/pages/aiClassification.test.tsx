import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";
import { createAppFetchMock } from "../test/mockFetch";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function importSample(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
    "https://onelink.shein.com/47/example",
  );
  await user.click(screen.getByRole("button", { name: /import products/i }));
  expect(await screen.findByText("Elegant Women's Dress")).toBeInTheDocument();
}

describe("AI category classification UI", () => {
  it("auto-classifies after import and shows AI vs final category", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));

    render(<HomePage />);
    await importSample(user);

    const card = await screen.findByTestId("product-card-1");
    expect(await within(card).findByText(/Classified:/i)).toBeInTheDocument();
    expect(within(card).getByText("96%")).toBeInTheDocument();
    expect(await within(card).findByText(/Post ready/i)).toBeInTheDocument();
    expect(within(card).getByText(/@jeremyorder/i)).toBeInTheDocument();
  });

  it("manual category override recalculates landed cost without reclassify", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(createAppFetchMock());
    vi.stubGlobal("fetch", fetchMock);

    render(<HomePage />);
    await importSample(user);
    const card = await screen.findByTestId("product-card-1");
    await within(card).findByText(/Classified:/i);

    const classifyCallsBefore = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes("/api/classify"),
    ).length;

    await user.click(
      within(card).getByRole("button", { name: /Change Category/i }),
    );
    await user.selectOptions(
      within(card).getByLabelText(/Final category for Elegant Women's Dress/i),
      "crop",
    );

    expect(within(card).getByText("3,950 ETB")).toBeInTheDocument();
    const classifyCallsAfter = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes("/api/classify"),
    ).length;
    expect(classifyCallsAfter).toBe(classifyCallsBefore);
  });

  it("shows classification failure with Retry", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/classify")) {
              return new Response(
                JSON.stringify({
                  error: "Classification failed",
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
    await importSample(user);

    const card = await screen.findByTestId("product-card-1");
    expect(
      await within(card).findByText("Classification failed"),
    ).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: /^Retry$/i }),
    ).toBeInTheDocument();
  });

  it("keeps aiCategory when finalCategory changes", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));

    render(<HomePage />);
    await importSample(user);
    const card = await screen.findByTestId("product-card-1");
    await within(card).findByText(/Classified:/i);

    await user.click(
      within(card).getByRole("button", { name: /Change Category/i }),
    );
    await user.selectOptions(
      within(card).getByLabelText(/Final category for Elegant Women's Dress/i),
      "bag",
    );

    expect(within(card).getByText(/Classified:/i).textContent).toMatch(/Dress/);
    expect(
      within(card).getByLabelText(/Final category for Elegant Women's Dress/i),
    ).toHaveValue("bag");
  });
});
