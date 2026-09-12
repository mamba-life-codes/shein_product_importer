import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";
import { createAppFetchMock } from "../test/mockFetch";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("HomePage", () => {
  it("renders URL input and import button", () => {
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));
    render(<HomePage />);
    expect(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /import products/i }),
    ).toBeInTheDocument();
  });

  it("renders products after successful import", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));

    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));

    expect(await screen.findByText("Elegant Women's Dress")).toBeInTheDocument();
    expect(screen.getByText(/1 products imported/i)).toBeInTheDocument();
  });

  it("displays import errors clearly", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/import")) {
              return new Response(
                JSON.stringify({ error: "Invalid URL", code: "invalid_url" }),
                { status: 400, headers: { "Content-Type": "application/json" } },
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
      "https://bad.example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid URL");
  });

  it("shows Settings entry point", () => {
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));
    render(<HomePage />);
    expect(screen.getByRole("button", { name: /Settings/i })).toBeInTheDocument();
  });
});

describe("approval after auto pipeline", () => {
  it("can approve after auto classification", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));
    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));
    const card = await screen.findByTestId("product-card-1");
    await within(card).findByText(/Post ready/i);
    await user.click(
      within(card).getByRole("button", { name: /✓ Approve/i }),
    );
    expect(within(card).getByText("✓ Approved")).toBeInTheDocument();
    expect(within(card).getByText(/@jeremyorder/i)).toBeInTheDocument();
  });
});
