import type { InstagramClient } from "./InstagramClient.js";
import {
  getInstagramAccountIdHint,
  InstagramGraphClient,
  isInstagramConfigured,
} from "./InstagramGraphClient.js";

export type {
  InstagramClient,
  InstagramSingleImagePost,
  InstagramCarouselPost,
  InstagramPublishResult,
} from "./InstagramClient.js";
export { InstagramError } from "./InstagramError.js";
export { InstagramGraphClient } from "./InstagramGraphClient.js";
export {
  getInstagramAccountIdHint,
  isInstagramConfigured,
} from "./InstagramGraphClient.js";
export {
  instagramPublishRequestSchema,
  selectInstagramImages,
  INSTAGRAM_CAPTION_MAX,
  INSTAGRAM_MAX_CAROUSEL_IMAGES,
  type InstagramPublishRequest,
} from "./publishSchema.js";
export {
  publishProductToInstagram,
  type InstagramPublishServiceResult,
} from "./publishProduct.js";

export function createInstagramClient(): InstagramClient {
  return new InstagramGraphClient();
}
