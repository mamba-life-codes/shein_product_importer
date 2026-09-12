import type {
  TelegramClient,
  TelegramMediaGroupPost,
  TelegramPhotoPost,
  TelegramSendResult,
} from "./TelegramClient.js";
import { TelegramError } from "./TelegramError.js";

type TelegramMessageResult = {
  message_id?: number;
  media_group_id?: string;
  chat?: { id?: number | string };
};

type TelegramApiResponse = {
  ok: boolean;
  description?: string;
  result?: TelegramMessageResult | TelegramMessageResult[];
};

/**
 * Official Telegram Bot API client (sendPhoto / sendMediaGroup with remote URLs).
 * Server-side only — never import from React.
 */
export class TelegramBotClient implements TelegramClient {
  constructor(
    private readonly options?: {
      botToken?: string;
      channelId?: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  async sendPhotoWithCaption(
    post: TelegramPhotoPost,
  ): Promise<TelegramSendResult> {
    const { botToken, channelId } = this.requireCredentials();

    if (!post.imageUrl.trim()) {
      throw new TelegramError(
        "missing_image",
        "Product image URL is required for Telegram publishing.",
      );
    }
    if (!post.caption.trim()) {
      throw new TelegramError(
        "empty_caption",
        "Caption is required for Telegram publishing.",
      );
    }

    const payload = await this.callTelegramApi(botToken, "sendPhoto", {
      chat_id: channelId,
      photo: post.imageUrl,
      caption: post.caption,
    });

    const message = Array.isArray(payload.result)
      ? payload.result[0]
      : payload.result;
    const messageId = message?.message_id;
    if (typeof messageId !== "number") {
      throw new TelegramError(
        "invalid_response",
        "Telegram response missing message_id.",
      );
    }

    return {
      messageId,
      chatId: message?.chat?.id ?? channelId,
      messageIds: [messageId],
      mediaGroupId: null,
    };
  }

  async sendMediaGroup(
    post: TelegramMediaGroupPost,
  ): Promise<TelegramSendResult> {
    const { botToken, channelId } = this.requireCredentials();

    const imageUrls = post.imageUrls
      .map((url) => url.trim())
      .filter((url) => url.length > 0);

    if (imageUrls.length < 2) {
      throw new TelegramError(
        "missing_image",
        "sendMediaGroup requires at least 2 image URLs.",
      );
    }
    if (imageUrls.length > 10) {
      throw new TelegramError(
        "too_many_images",
        "Telegram media groups support at most 10 images.",
      );
    }
    if (!post.caption.trim()) {
      throw new TelegramError(
        "empty_caption",
        "Caption is required for Telegram publishing.",
      );
    }

    const media = imageUrls.map((url, index) =>
      index === 0
        ? { type: "photo" as const, media: url, caption: post.caption }
        : { type: "photo" as const, media: url },
    );

    const payload = await this.callTelegramApi(botToken, "sendMediaGroup", {
      chat_id: channelId,
      media,
    });

    if (!Array.isArray(payload.result) || payload.result.length === 0) {
      throw new TelegramError(
        "invalid_response",
        "Telegram media group response missing messages.",
      );
    }

    const messageIds = payload.result
      .map((message) => message.message_id)
      .filter((id): id is number => typeof id === "number");

    if (messageIds.length === 0) {
      throw new TelegramError(
        "invalid_response",
        "Telegram response missing message_id.",
      );
    }

    const first = payload.result[0];
    return {
      messageId: messageIds[0],
      chatId: first?.chat?.id ?? channelId,
      messageIds,
      mediaGroupId:
        typeof first?.media_group_id === "string"
          ? first.media_group_id
          : null,
    };
  }

  private requireCredentials(): { botToken: string; channelId: string } {
    const botToken = this.options?.botToken ?? process.env.TELEGRAM_BOT_TOKEN;
    const channelId =
      this.options?.channelId ?? process.env.TELEGRAM_CHANNEL_ID;

    if (!botToken?.trim()) {
      throw new TelegramError(
        "missing_bot_token",
        "TELEGRAM_BOT_TOKEN is not configured on the server.",
      );
    }
    if (!channelId?.trim()) {
      throw new TelegramError(
        "missing_channel_id",
        "TELEGRAM_CHANNEL_ID is not configured on the server.",
      );
    }

    return { botToken, channelId };
  }

  private async callTelegramApi(
    botToken: string,
    method: "sendPhoto" | "sendMediaGroup",
    body: Record<string, unknown>,
  ): Promise<TelegramApiResponse> {
    const fetchImpl = this.options?.fetchImpl ?? fetch;
    const endpoint = `https://api.telegram.org/bot${botToken}/${method}`;

    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new TelegramError(
        "network_error",
        `Unable to reach Telegram: ${sanitizeTelegramDetail(detail)}`,
      );
    }

    let payload: TelegramApiResponse | null = null;
    try {
      payload = (await response.json()) as TelegramApiResponse;
    } catch {
      throw new TelegramError(
        "invalid_response",
        "Telegram returned an invalid response.",
      );
    }

    if (!response.ok || !payload.ok) {
      const description = sanitizeTelegramDetail(
        payload.description ?? `HTTP ${response.status}`,
      );
      // Common case: Telegram cannot fetch SHEIN CDN URLs.
      if (
        /failed to get http url content|wrong type of the web page content|wrong file identifier|failed to.*url/i.test(
          description,
        )
      ) {
        throw new TelegramError(
          "image_url_rejected",
          `Telegram rejected the image URL. SHEIN CDN links may be blocked. Detail: ${description}`,
        );
      }
      throw new TelegramError(
        "api_error",
        `Telegram API failure: ${description}`,
      );
    }

    return payload;
  }
}

/** Strip accidental token leakage from error text. */
function sanitizeTelegramDetail(detail: string): string {
  return detail
    .replace(/bot[0-9]+:[A-Za-z0-9_-]+/gi, "bot<redacted>")
    .replace(/TELEGRAM_BOT_TOKEN=\S+/gi, "TELEGRAM_BOT_TOKEN=<redacted>");
}
