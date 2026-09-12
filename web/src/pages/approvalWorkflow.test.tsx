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

async function importSample(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
    "https://onelink.shein.com/47/example",
  );
  await user.click(screen.getByRole("button", { name: /import products/i }));
  expect(await screen.findByText("Elegant Women's Dress")).toBeInTheDocument();
  const card = await screen.findByTestId("product-card-1");
  await within(card).findByText(/Post ready|Classification failed/i);
}

describe("product approval workflow", () => {
  it("starts all imported products as pending", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock(undefined, [
          makeProduct({ id: "1", name: "Dress A" }),
          makeProduct({ id: "2", name: "Dress B" }),
        ]),
      ),
    );
    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));

    expect(await screen.findByText("Dress A")).toBeInTheDocument();
    expect(screen.getByLabelText("Approval counters")).toHaveTextContent(
      "Approved: 0",
    );
    expect(screen.getByLabelText("Approval counters")).toHaveTextContent(
      "Pending: 2",
    );
  });

  it("approve requires final category (auto-set by classify)", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));
    render(<HomePage />);
    await importSample(user);
    const card = screen.getByTestId("product-card-1");
    await user.click(
      within(card).getByRole("button", { name: /✓ Approve/i }),
    );
    expect(within(card).getByText("✓ Approved")).toBeInTheDocument();
  });

  it("reject works without category after classify failure", async () => {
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
    const card = screen.getByTestId("product-card-1");
    await user.click(within(card).getByRole("button", { name: /^Reject$/i }));
    expect(within(card).getByText("Rejected")).toBeInTheDocument();
  });

  it("filters approved products", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));
    render(<HomePage />);
    await importSample(user);
    const card = screen.getByTestId("product-card-1");
    await user.click(
      within(card).getByRole("button", { name: /✓ Approve/i }),
    );
    await user.click(screen.getByRole("button", { name: /^Approved$/i }));
    expect(screen.getByText("Elegant Women's Dress")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Pending$/i }));
    expect(screen.getByText(/No products in this filter/i)).toBeInTheDocument();
  });
});
