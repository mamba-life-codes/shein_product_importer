import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";
import { makeProduct } from "../test/fixtures";
import { createAppFetchMock } from "../test/mockFetch";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function importApproveReady(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
    "https://onelink.shein.com/47/example",
  );
  await user.click(screen.getByRole("button", { name: /import products/i }));
  await screen.findByText("Elegant Women's Dress");
  await screen.findByText(/Post ready/i);
  await user.click(screen.getByRole("button", { name: /✓ Approve/i }));
}

describe("Telegram publish UI", () => {
  it("pending product has no publish button", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));
    render(<HomePage />);
    await user.type(
      screen.getByPlaceholderText("Paste SHEIN shared-cart URL"),
      "https://onelink.shein.com/47/example",
    );
    await user.click(screen.getByRole("button", { name: /import products/i }));
    await screen.findByText(/Post ready/i);
    expect(
      screen.queryByRole("button", { name: /Post to Telegram/i }),
    ).not.toBeInTheDocument();
  });

  it("approved product with content shows publish button", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(createAppFetchMock()));
    render(<HomePage />);
    await importApproveReady(user);
    expect(
      screen.getByRole("button", { name: /Post to Telegram/i }),
    ).toBeInTheDocument();
  });

  it("publishing shows loading then Posted", async () => {
    const user = userEvent.setup();
    let resolvePublish!: (value: Response) => void;
    const publishPromise = new Promise<Response>((resolve) => {
      resolvePublish = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url) => {
            if (url.includes("/api/telegram/publish")) {
              return publishPromise;
            }
            return null;
          },
        ]),
      ),
    );

    render(<HomePage />);
    await importApproveReady(user);
    await user.click(screen.getByRole("button", { name: /Post to Telegram/i }));
    expect(screen.getByRole("button", { name: /Posting\.\.\./i })).toBeDisabled();

    resolvePublish(
      new Response(
        JSON.stringify({ ok: true, messageId: 101, chatId: "-1001" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    expect(
      await screen.findByText("✓ Posted to Telegram"),
    ).toBeInTheDocument();
  });

  it("failed publishing shows error and preserves edited caption", async () => {
    const user = userEvent.setup();
    let publishBody: unknown = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock([
          async (url, init) => {
            if (url.includes("/api/telegram/publish")) {
              publishBody = JSON.parse(String(init?.body));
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
    await importApproveReady(user);

    await user.click(screen.getByRole("button", { name: /^Edit$/i }));
    const textarea = screen.getByLabelText(
      /Edit caption for Elegant Women's Dress/i,
    );
    await user.clear(textarea);
    await user.type(textarea, "Human edited caption");
    await user.click(screen.getByRole("button", { name: /^Done$/i }));

    await user.click(screen.getByRole("button", { name: /Post to Telegram/i }));
    expect(
      await screen.findByText("Unable to post to Telegram. Please try again."),
    ).toBeInTheDocument();
    expect(screen.getByText("Human edited caption")).toBeInTheDocument();
    expect(publishBody).toMatchObject({
      approvalStatus: "approved",
      caption: "Human edited caption",
    });
  });

  it("successful multi-image publish shows Posted", async () => {
    const user = userEvent.setup();
    const multi = makeProduct({
      images: [
        "https://example.com/1.jpg",
        "https://example.com/2.jpg",
        "https://example.com/3.jpg",
      ],
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        createAppFetchMock(
          [
            async (url) => {
              if (url.includes("/api/telegram/publish")) {
                return new Response(
                  JSON.stringify({
                    ok: true,
                    messageId: 201,
                    chatId: "-1001",
                    messageIds: [201, 202, 203],
                    mediaGroupId: "mg-test",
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
          [multi],
        ),
      ),
    );

    render(<HomePage />);
    await importApproveReady(user);
    await user.click(screen.getByRole("button", { name: /Post to Telegram/i }));
    expect(
      await screen.findByText("✓ Posted to Telegram"),
    ).toBeInTheDocument();
    expect(screen.getByText(/@jeremyorder/i)).toBeInTheDocument();
  });
});
