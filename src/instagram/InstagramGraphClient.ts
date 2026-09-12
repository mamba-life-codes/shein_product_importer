import type {
  InstagramCarouselPost,
  InstagramClient,
  InstagramPublishResult,
  InstagramSingleImagePost,
} from "./InstagramClient.js";
import { InstagramError } from "./InstagramError.js";

const DEFAULT_GRAPH_VERSION = "v21.0";
const POLL_INTERVAL_MS = 2_000;
const POLL_MAX_ATTEMPTS = 30;

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

type GraphErrorBody = {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
  };
};

/**
 * Meta Instagram Graph API content publishing client.
 * Server-side only — never import from React/Vite.
 *
 * Flow:
 * 1) POST /{ig-user-id}/media (create container)
 * 2) Poll container status_code until FINISHED
 * 3) POST /{ig-user-id}/media_publish
 */
export class InstagramGraphClient implements InstagramClient {
  constructor(
    private readonly options?: {
      accessToken?: string;
      igUserId?: string;
      graphVersion?: string;
      fetchImpl?: FetchImpl;
      pollIntervalMs?: number;
      pollMaxAttempts?: number;
    },
  ) {}

  async publishSingleImage(
    post: InstagramSingleImagePost,
  ): Promise<InstagramPublishResult> {
    const { accessToken, igUserId, graphVersion, fetchImpl } =
      this.requireCredentials();
    if (!post.imageUrl.trim()) {
      throw new InstagramError(
        "missing_image",
        "Instagram publishing requires at least one image.",
      );
    }
    if (!post.caption.trim()) {
      throw new InstagramError("empty_caption", "Caption is required.");
    }

    const creationId = await this.createImageContainer({
      igUserId,
      accessToken,
      graphVersion,
      fetchImpl,
      imageUrl: post.imageUrl,
      caption: post.caption,
      isCarouselItem: false,
    });
    await this.waitUntilFinished(creationId, accessToken, graphVersion, fetchImpl);
    const mediaId = await this.publishContainer(
      igUserId,
      creationId,
      accessToken,
      graphVersion,
      fetchImpl,
    );
    return { mediaId, creationId };
  }

  async publishCarousel(
    post: InstagramCarouselPost,
  ): Promise<InstagramPublishResult> {
    const { accessToken, igUserId, graphVersion, fetchImpl } =
      this.requireCredentials();
    if (post.imageUrls.length < 2) {
      throw new InstagramError(
        "invalid_request",
        "Carousel publishing requires at least 2 images.",
      );
    }
    if (post.imageUrls.length > 10) {
      throw new InstagramError(
        "too_many_images",
        "Instagram carousels support at most 10 images.",
      );
    }
    if (!post.caption.trim()) {
      throw new InstagramError("empty_caption", "Caption is required.");
    }

    const childCreationIds: string[] = [];
    for (const imageUrl of post.imageUrls) {
      const childId = await this.createImageContainer({
        igUserId,
        accessToken,
        graphVersion,
        fetchImpl,
        imageUrl,
        isCarouselItem: true,
      });
      await this.waitUntilFinished(childId, accessToken, graphVersion, fetchImpl);
      childCreationIds.push(childId);
    }

    const carouselId = await this.createCarouselContainer({
      igUserId,
      accessToken,
      graphVersion,
      fetchImpl,
      children: childCreationIds,
      caption: post.caption,
    });
    await this.waitUntilFinished(carouselId, accessToken, graphVersion, fetchImpl);
    const mediaId = await this.publishContainer(
      igUserId,
      carouselId,
      accessToken,
      graphVersion,
      fetchImpl,
    );
    return {
      mediaId,
      creationId: carouselId,
      childCreationIds,
    };
  }

  private requireCredentials(): {
    accessToken: string;
    igUserId: string;
    graphVersion: string;
    fetchImpl: FetchImpl;
  } {
    const accessToken =
      this.options?.accessToken ?? process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
    const igUserId =
      this.options?.igUserId ??
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim();
    if (!accessToken) {
      throw new InstagramError(
        "missing_access_token",
        "Instagram is not configured on the server.",
      );
    }
    if (!igUserId) {
      throw new InstagramError(
        "missing_account_id",
        "Instagram is not configured on the server.",
      );
    }
    return {
      accessToken,
      igUserId,
      graphVersion:
        this.options?.graphVersion ??
        process.env.INSTAGRAM_GRAPH_API_VERSION?.trim() ??
        DEFAULT_GRAPH_VERSION,
      fetchImpl: this.options?.fetchImpl ?? fetch,
    };
  }

  private async createImageContainer(input: {
    igUserId: string;
    accessToken: string;
    graphVersion: string;
    fetchImpl: FetchImpl;
    imageUrl: string;
    caption?: string;
    isCarouselItem: boolean;
  }): Promise<string> {
    const params = new URLSearchParams({
      image_url: input.imageUrl,
      access_token: input.accessToken,
    });
    if (input.isCarouselItem) {
      params.set("is_carousel_item", "true");
    } else if (input.caption) {
      params.set("caption", input.caption);
    }

    const data = await this.graphPost<{ id?: string }>(
      input.fetchImpl,
      `https://graph.facebook.com/${input.graphVersion}/${input.igUserId}/media`,
      params,
    );
    if (!data.id) {
      throw new InstagramError(
        "invalid_response",
        "Instagram returned an invalid media container response.",
      );
    }
    return data.id;
  }

  private async createCarouselContainer(input: {
    igUserId: string;
    accessToken: string;
    graphVersion: string;
    fetchImpl: FetchImpl;
    children: string[];
    caption: string;
  }): Promise<string> {
    const params = new URLSearchParams({
      media_type: "CAROUSEL",
      children: input.children.join(","),
      caption: input.caption,
      access_token: input.accessToken,
    });
    const data = await this.graphPost<{ id?: string }>(
      input.fetchImpl,
      `https://graph.facebook.com/${input.graphVersion}/${input.igUserId}/media`,
      params,
    );
    if (!data.id) {
      throw new InstagramError(
        "invalid_response",
        "Instagram returned an invalid carousel container response.",
      );
    }
    return data.id;
  }

  private async waitUntilFinished(
    creationId: string,
    accessToken: string,
    graphVersion: string,
    fetchImpl: FetchImpl,
  ): Promise<void> {
    const interval = this.options?.pollIntervalMs ?? POLL_INTERVAL_MS;
    const maxAttempts = this.options?.pollMaxAttempts ?? POLL_MAX_ATTEMPTS;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const status = await this.getContainerStatus(
        creationId,
        accessToken,
        graphVersion,
        fetchImpl,
      );
      if (status === "FINISHED") {
        return;
      }
      if (status === "ERROR" || status === "EXPIRED") {
        throw new InstagramError(
          "media_creation_failed",
          "Instagram could not prepare the media container. The image URL may be unreachable.",
        );
      }
      await sleep(interval);
    }

    throw new InstagramError(
      "timeout",
      "Instagram media processing timed out. Please try again.",
    );
  }

  private async getContainerStatus(
    creationId: string,
    accessToken: string,
    graphVersion: string,
    fetchImpl: FetchImpl,
  ): Promise<string> {
    const url = new URL(
      `https://graph.facebook.com/${graphVersion}/${creationId}`,
    );
    url.searchParams.set("fields", "status_code");
    url.searchParams.set("access_token", accessToken);
    const data = await this.graphGet<{ status_code?: string }>(
      fetchImpl,
      url.toString(),
    );
    return (data.status_code ?? "IN_PROGRESS").toUpperCase();
  }

  private async publishContainer(
    igUserId: string,
    creationId: string,
    accessToken: string,
    graphVersion: string,
    fetchImpl: FetchImpl,
  ): Promise<string> {
    const params = new URLSearchParams({
      creation_id: creationId,
      access_token: accessToken,
    });
    const data = await this.graphPost<{ id?: string }>(
      fetchImpl,
      `https://graph.facebook.com/${graphVersion}/${igUserId}/media_publish`,
      params,
    );
    if (!data.id) {
      throw new InstagramError(
        "invalid_response",
        "Instagram returned an invalid publish response.",
      );
    }
    return data.id;
  }

  private async graphPost<T>(
    fetchImpl: FetchImpl,
    url: string,
    params: URLSearchParams,
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      });
    } catch {
      throw new InstagramError(
        "network_error",
        "Unable to reach Instagram. Please try again.",
      );
    }
    return this.parseGraphResponse<T>(response);
  }

  private async graphGet<T>(fetchImpl: FetchImpl, url: string): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(url, { method: "GET" });
    } catch {
      throw new InstagramError(
        "network_error",
        "Unable to reach Instagram. Please try again.",
      );
    }
    return this.parseGraphResponse<T>(response);
  }

  private async parseGraphResponse<T>(response: Response): Promise<T> {
    const raw = (await response.json().catch(() => null)) as
      | (T & GraphErrorBody)
      | GraphErrorBody
      | null;

    if (!response.ok || (raw && "error" in raw && raw.error)) {
      throw mapGraphError(raw?.error, response.status);
    }
    if (!raw) {
      throw new InstagramError(
        "invalid_response",
        "Instagram returned an empty response.",
      );
    }
    return raw as T;
  }
}

function mapGraphError(
  error: GraphErrorBody["error"] | undefined,
  httpStatus: number,
): InstagramError {
  const message = error?.message ?? "Instagram API request failed.";
  const code = error?.code;
  const subcode = error?.error_subcode;

  if (httpStatus === 401 || code === 190) {
    return new InstagramError(
      "invalid_credentials",
      "Instagram credentials are invalid or expired.",
    );
  }
  if (code === 4 || code === 17 || code === 32 || httpStatus === 429) {
    return new InstagramError(
      "rate_limit",
      "Instagram rate limit reached. Please try again later.",
    );
  }
  if (
    /permission|OAuthException|(#10)/i.test(message) ||
    code === 10 ||
    code === 200
  ) {
    return new InstagramError(
      "insufficient_permissions",
      "Instagram account is missing required publishing permissions.",
    );
  }
  if (/image|download|url|media/i.test(message) || subcode === 2207052) {
    return new InstagramError(
      "invalid_image_url",
      "Instagram could not use the product image URL. The CDN link may be blocked.",
    );
  }
  return new InstagramError("api_error", "Unable to post to Instagram. Please try again.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isInstagramConfigured(): boolean {
  return Boolean(
    process.env.INSTAGRAM_ACCESS_TOKEN?.trim() &&
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim(),
  );
}

export function getInstagramAccountIdHint(): string | null {
  const id = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim();
  if (!id) {
    return null;
  }
  if (id.length <= 4) {
    return `••••${id}`;
  }
  return `••••••••${id.slice(-4)}`;
}
