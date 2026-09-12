export type InstagramSingleImagePost = {
  imageUrl: string;
  caption: string;
};

export type InstagramCarouselPost = {
  imageUrls: string[];
  caption: string;
};

export type InstagramPublishResult = {
  /** Published Instagram media id */
  mediaId: string;
  /** Container creation id(s) used during publish */
  creationId?: string;
  childCreationIds?: string[];
};

/**
 * Provider-agnostic Instagram publisher.
 * Swap InstagramGraphClient later without changing callers.
 */
export interface InstagramClient {
  publishSingleImage(
    post: InstagramSingleImagePost,
  ): Promise<InstagramPublishResult>;
  publishCarousel(post: InstagramCarouselPost): Promise<InstagramPublishResult>;
}
