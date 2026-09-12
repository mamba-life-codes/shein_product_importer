import type { TelegramClient } from "./TelegramClient.js";
import { TelegramBotClient } from "./TelegramBotClient.js";

export type {
  TelegramClient,
  TelegramPhotoPost,
  TelegramMediaGroupPost,
  TelegramSendResult,
} from "./TelegramClient.js";
export { TelegramBotClient } from "./TelegramBotClient.js";
export { TelegramError } from "./TelegramError.js";
export {
  telegramPublishRequestSchema,
  resolvePublishImageUrl,
  selectTelegramImages,
  TELEGRAM_MAX_MEDIA_GROUP_IMAGES,
  type TelegramPublishRequest,
} from "./publishSchema.js";

export function createTelegramClient(): TelegramClient {
  return new TelegramBotClient();
}
