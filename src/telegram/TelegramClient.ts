export type TelegramPhotoPost = {
  imageUrl: string;
  caption: string;
};

/** 2–10 remote image URLs; caption is attached to the first media item only. */
export type TelegramMediaGroupPost = {
  imageUrls: string[];
  caption: string;
};

export type TelegramSendResult = {
  /** First message id (V0.4 compatibility). */
  messageId: number;
  chatId: string | number;
  /** All message ids when a media group was posted. */
  messageIds?: number[];
  mediaGroupId?: string | null;
};

/**
 * Provider-agnostic Telegram publisher.
 * Swap TelegramBotClient later without changing callers.
 */
export interface TelegramClient {
  sendPhotoWithCaption(post: TelegramPhotoPost): Promise<TelegramSendResult>;
  sendMediaGroup(post: TelegramMediaGroupPost): Promise<TelegramSendResult>;
}
