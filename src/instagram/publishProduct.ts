import type {
  InstagramClient,
  InstagramPublishResult,
} from "./InstagramClient.js";
import { InstagramError } from "./InstagramError.js";
import {
  INSTAGRAM_CAPTION_MAX,
  selectInstagramImages,
  type InstagramPublishRequest,
} from "./publishSchema.js";
import type {
  ProductEventRepository,
  ProductPatch,
  ProductRepository,
} from "../repositories/types.js";

export type InstagramPublishServiceResult = InstagramPublishResult & {
  imageCount: number;
  mode: "single" | "carousel";
};

/**
 * Publish an approved product to Instagram and persist Instagram-only state.
 * Never touches Telegram fields.
 */
export async function publishProductToInstagram(input: {
  request: InstagramPublishRequest;
  client: InstagramClient;
  products: ProductRepository;
  events: ProductEventRepository;
  /** When provided (e.g. cached media), overrides source URL selection. */
  imageUrls?: string[];
  recordEventSafe?: (
    productId: string,
    eventType: "instagram_published" | "instagram_publish_failed",
    metadata?: Record<string, unknown>,
  ) => Promise<void>;
}): Promise<InstagramPublishServiceResult> {
  const { request, client, products } = input;
  const { product, approvalStatus, caption } = request;

  if (approvalStatus !== "approved") {
    throw new InstagramError(
      "not_approved",
      "Only approved products can be posted to Instagram.",
    );
  }

  const trimmedCaption = caption.trim();
  if (!trimmedCaption) {
    throw new InstagramError("empty_caption", "Caption is required.");
  }
  if (trimmedCaption.length > INSTAGRAM_CAPTION_MAX) {
    throw new InstagramError(
      "caption_too_long",
      `Caption must be at most ${INSTAGRAM_CAPTION_MAX} characters.`,
    );
  }

  const imageUrls =
    input.imageUrls && input.imageUrls.length > 0
      ? input.imageUrls
      : selectInstagramImages(product);
  if (imageUrls.length === 0) {
    throw new InstagramError(
      "missing_image",
      "No usable product images",
    );
  }

  const postingPatch: ProductPatch = {
    instagramPostingStatus: "posting",
    instagramError: null,
  };
  try {
    await products.update(product.id, postingPatch);
  } catch {
    // Best-effort — publish may still succeed for in-memory/missing rows
  }

  try {
    const result =
      imageUrls.length === 1
        ? await client.publishSingleImage({
            imageUrl: imageUrls[0],
            caption: trimmedCaption,
          })
        : await client.publishCarousel({
            imageUrls,
            caption: trimmedCaption,
          });

    const publishedAt = new Date().toISOString();
    await products.update(product.id, {
      instagramPublished: true,
      instagramPostingStatus: "published",
      instagramMediaId: result.mediaId,
      instagramPublishedAt: publishedAt,
      instagramError: null,
    });

    if (input.recordEventSafe) {
      await input.recordEventSafe(product.id, "instagram_published", {
        mediaId: result.mediaId,
        imageCount: imageUrls.length,
      });
    } else {
      try {
        await input.events.record(product.id, "instagram_published", {
          mediaId: result.mediaId,
          imageCount: imageUrls.length,
        });
      } catch {
        // ignore
      }
    }

    return {
      ...result,
      imageCount: imageUrls.length,
      mode: imageUrls.length === 1 ? "single" : "carousel",
    };
  } catch (error) {
    const code =
      error instanceof InstagramError ? error.code : "unexpected_error";
    const message =
      error instanceof InstagramError
        ? error.message
        : "Unable to post to Instagram. Please try again.";

    try {
      await products.update(product.id, {
        instagramPublished: false,
        instagramPostingStatus: "failed",
        instagramError: message,
      });
    } catch {
      // ignore persistence failure after publish failure
    }

    if (input.recordEventSafe) {
      await input.recordEventSafe(product.id, "instagram_publish_failed", {
        code,
        message,
      });
    } else {
      try {
        await input.events.record(product.id, "instagram_publish_failed", {
          code,
          message,
        });
      } catch {
        // ignore
      }
    }

    throw error instanceof InstagramError
      ? error
      : new InstagramError("unexpected_error", message);
  }
}
