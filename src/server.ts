import "dotenv/config";
import cors from "cors";
import express from "express";
import {
  ClassificationError,
  ContentGenerationError,
  TikTokConceptError,
  classifyProductInputSchema,
  createClassifier,
  createContentGenerator,
  createTikTokConceptGenerator,
  createTikTokPlanGenerator,
  generateContentInputSchema,
  getAiProvider,
  getGeminiModel,
  getOllamaModel,
  getOllamaTimeoutMs,
  tikTokFormatIdSchema,
} from "./ai/index.js";
import { calculateLandedCost } from "./pricing/calculatePrice.js";
import { isProductCategory, resolveCategoryId } from "./pricing/categories.js";
import {
  bootstrapPersistence,
  getRepositories,
  recordEventSafe,
  type PersistedProduct,
  type ProductPatch,
} from "./repositories/index.js";
import { SheinClient, SheinClientError } from "./shein/SheinClient.js";
import {
  SheinParseError,
  SheinProductParser,
} from "./shein/SheinProductParser.js";
import {
  getCategorySettingsService,
  getPricingSettingsService,
  getSocialContentSettingsService,
  getTikTokBrandSettingsService,
  type CategoryConfig,
} from "./settings/index.js";
import {
  createTelegramClient,
  TelegramError,
  telegramPublishRequestSchema,
} from "./telegram/index.js";
import {
  createInstagramClient,
  getInstagramAccountIdHint,
  InstagramError,
  instagramPublishRequestSchema,
  isInstagramConfigured,
  publishProductToInstagram,
} from "./instagram/index.js";
import {
  createZipArchive,
  findRecentProductUsage,
  generateTikTokDraft,
  getTikTokFormat,
  coerceFormatForProductCount,
  isTikTokContentStatus,
  buildStatusTransitionPatch,
  patchesForSuccessfulExport,
  TikTokStatusError,
  regenerateTikTokContent,
  reRenderTikTokContent,
  toTikTokProductRef,
  TIKTOK_FORMAT_LIST,
  TIKTOK_TONES,
  DEFAULT_TIKTOK_TONE,
  createTikTokContentPlan,
  generatePostFromPlanItem,
  generateAllPlanItems,
  planProductDisplayName,
  PLAN_DEFAULT_POSTS,
  PLAN_MAX_POSTS,
  PLAN_MIN_POSTS,
  PLAN_MAX_PRODUCTS,
  PLAN_MIN_PRODUCTS,
  type TikTokContentStatus,
  type TikTokSlide,
  type TikTokTone,
  type TikTokPlanItem,
} from "./tiktok/index.js";
import { tikTokToneSchema } from "./ai/tiktokConceptSchema.js";
import {
  cacheProductMedia,
  getPublishableProductImages,
  LocalProductMediaStorage,
} from "./media/index.js";
import {
  INSTAGRAM_MAX_CAROUSEL_IMAGES,
} from "./instagram/publishSchema.js";
import {
  TELEGRAM_MAX_MEDIA_GROUP_IMAGES,
} from "./telegram/publishSchema.js";
import { z } from "zod";

const PORT = Number(process.env.PORT) || 3001;
const classifier = createClassifier();
const contentGenerator = createContentGenerator();
const tiktokConceptGenerator = createTikTokConceptGenerator();
const tiktokPlanGenerator = createTikTokPlanGenerator();
const telegramClient = createTelegramClient();
const instagramClient = createInstagramClient();
const categorySettings = getCategorySettingsService();
const pricingSettings = getPricingSettingsService();
const socialContentSettings = getSocialContentSettingsService();
const tiktokBrandSettings = getTikTokBrandSettingsService();
const repos = getRepositories();

const app = express();
app.use(cors());
app.use(express.json({ limit: "256kb" }));

function toApiProduct(product: PersistedProduct) {
  return {
    ...product,
    reviewStatus: product.approvalStatus,
    calculatedPrice: product.landedCost,
  };
}

/** Best-effort cache + prefer stable assets for social publishing. */
async function resolvePublishableImages(
  product: {
    id: string;
    primaryImage?: string | null;
    images?: string[];
  },
  max: number,
): Promise<string[]> {
  try {
    await cacheProductMedia({
      product,
      mediaRepo: repos.productMedia,
      storage: repos.productMediaStorage,
      maxImages: max,
    });
  } catch (error) {
    console.error("Product media cache failed:", error);
  }
  return getPublishableProductImages({
    product,
    mediaRepo: repos.productMedia,
    max,
  });
}

async function persistCategories(): Promise<void> {
  await repos.categories.replaceAll(categorySettings.getAll());
}

async function persistPricing(): Promise<void> {
  await repos.pricing.save(pricingSettings.get());
}

async function persistSocialContent(): Promise<void> {
  await repos.social.save(socialContentSettings.get());
}

function mapDbError(error: unknown): { status: number; message: string; code: string } {
  const message =
    error instanceof Error ? error.message : "Database unavailable.";
  if (message.includes("Database unavailable") || message.includes("not saved")) {
    return {
      status: 503,
      message: message.includes("Database unavailable")
        ? message
        : "Database unavailable. Product was not saved.",
      code: "database_unavailable",
    };
  }
  if (message.includes("not found")) {
    return { status: 404, message, code: "not_found" };
  }
  return { status: 500, message, code: "persistence_error" };
}

app.get("/api/health", (_req, res) => {
  const aiProvider = getAiProvider();
  res.json({
    ok: true,
    persistence: repos.persistenceMode,
    aiProvider,
    aiModel: aiProvider === "ollama" ? getOllamaModel() : getGeminiModel(),
    ...(aiProvider === "ollama"
      ? { ollamaTimeoutMs: getOllamaTimeoutMs() }
      : {}),
    instagramConfigured: isInstagramConfigured(),
  });
});

/**
 * GET /api/instagram/status
 * Connection status only — never returns the access token.
 */
app.get("/api/instagram/status", (_req, res) => {
  const configured = isInstagramConfigured();
  res.json({
    configured,
    status: configured ? "connected" : "not_connected",
    businessAccountIdHint: getInstagramAccountIdHint(),
    note: "Instagram credentials are configured via server environment variables only.",
  });
});

/**
 * GET /api/products
 * Authoritative product list from persistence.
 */
app.get("/api/products", async (_req, res) => {
  try {
    const products = await repos.products.list();
    res.json({ products: products.map(toApiProduct) });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * PATCH /api/products/:id
 * Persist approval, category, content, publish fields, AI results.
 */
app.patch("/api/products/:id", async (req, res) => {
  const id = req.params.id;
  const body = req.body ?? {};
  const patch: ProductPatch = {};

  if (body.approvalStatus === "pending" || body.approvalStatus === "approved" || body.approvalStatus === "rejected") {
    patch.approvalStatus = body.approvalStatus;
  }
  if ("finalCategory" in body) {
    patch.finalCategory =
      typeof body.finalCategory === "string" ? body.finalCategory : null;
  }
  if ("aiCategory" in body) {
    patch.aiCategory =
      typeof body.aiCategory === "string" ? body.aiCategory : null;
  }
  if ("aiConfidence" in body) {
    patch.aiConfidence =
      typeof body.aiConfidence === "number" ? body.aiConfidence : null;
  }
  if ("aiReason" in body) {
    patch.aiReason = typeof body.aiReason === "string" ? body.aiReason : null;
  }
  if ("landedCost" in body) {
    patch.landedCost =
      typeof body.landedCost === "number" ? body.landedCost : null;
  }
  if ("published" in body && typeof body.published === "boolean") {
    patch.published = body.published;
  }
  if (
    body.postingStatus === "not_posted" ||
    body.postingStatus === "posting" ||
    body.postingStatus === "posted" ||
    body.postingStatus === "failed"
  ) {
    patch.postingStatus = body.postingStatus;
  }
  if ("socialContent" in body) {
    const sc = body.socialContent;
    if (sc === null) {
      patch.socialContent = null;
    } else if (
      sc &&
      typeof sc.title === "string" &&
      typeof sc.body === "string" &&
      typeof sc.caption === "string"
    ) {
      patch.socialContent = {
        title: sc.title,
        body: sc.body,
        caption: sc.caption,
      };
    }
  }
  if ("generatedContent" in body) {
    const gc = body.generatedContent;
    if (gc === null) {
      patch.generatedContent = null;
    } else if (
      gc &&
      typeof gc.title === "string" &&
      typeof gc.body === "string" &&
      typeof gc.caption === "string"
    ) {
      patch.generatedContent = {
        title: gc.title,
        body: gc.body,
        caption: gc.caption,
      };
    }
  }
  if ("telegramPost" in body) {
    patch.telegramPost = body.telegramPost ?? null;
  }
  if ("instagramPublished" in body && typeof body.instagramPublished === "boolean") {
    patch.instagramPublished = body.instagramPublished;
  }
  if (
    body.instagramPostingStatus === "idle" ||
    body.instagramPostingStatus === "posting" ||
    body.instagramPostingStatus === "published" ||
    body.instagramPostingStatus === "failed"
  ) {
    patch.instagramPostingStatus = body.instagramPostingStatus;
  }
  if ("instagramMediaId" in body) {
    patch.instagramMediaId =
      typeof body.instagramMediaId === "string" ? body.instagramMediaId : null;
  }
  if ("instagramPublishedAt" in body) {
    patch.instagramPublishedAt =
      typeof body.instagramPublishedAt === "string"
        ? body.instagramPublishedAt
        : null;
  }
  if ("instagramError" in body) {
    patch.instagramError =
      typeof body.instagramError === "string" ? body.instagramError : null;
  }

  try {
    const updated = await repos.products.update(id, patch);

    if (patch.approvalStatus === "approved") {
      await recordEventSafe(repos, id, "approved");
    } else if (patch.approvalStatus === "rejected") {
      await recordEventSafe(repos, id, "rejected");
    }
    if (patch.finalCategory !== undefined) {
      await recordEventSafe(repos, id, "category_changed", {
        finalCategory: patch.finalCategory,
      });
    }
    if (patch.socialContent !== undefined) {
      await recordEventSafe(repos, id, "content_edited");
    }
    if (patch.aiCategory !== undefined) {
      await recordEventSafe(repos, id, "classified", {
        aiCategory: patch.aiCategory,
      });
    }
    if (patch.generatedContent !== undefined) {
      await recordEventSafe(repos, id, "content_generated");
    }

    res.json({ product: toApiProduct(updated) });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * POST /api/import
 * Body: { url: string }
 * Extracts SHEIN products and upserts into persistence.
 */
app.post("/api/import", async (req, res) => {
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!url) {
    res.status(400).json({ error: "Invalid URL", code: "invalid_url" });
    return;
  }

  try {
    const client = new SheinClient();
    const fetched = await client.fetchCartShareResponse(url);
    const parser = new SheinProductParser();
    const result = parser.parse(fetched.raw, fetched.sourceUrl);

    if (result.totalProducts === 0) {
      res.status(404).json({
        error: "No products found",
        code: "empty_product_list",
      });
      return;
    }

    let persisted: PersistedProduct[];
    try {
      persisted = await repos.products.upsertFromImport(
        result.products.map((product) => ({
          product,
          sourceUrl: result.sourceUrl,
          extractedAt: result.extractedAt,
        })),
      );
    } catch (error) {
      const mapped = mapDbError(error);
      res.status(mapped.status).json({
        error: mapped.message,
        code: mapped.code,
      });
      return;
    }

    for (const product of persisted) {
      await recordEventSafe(repos, product.id, "imported", {
        sourceUrl: result.sourceUrl,
      });
      // Non-blocking media cache — publishing still falls back to source URLs.
      void cacheProductMedia({
        product,
        mediaRepo: repos.productMedia,
        storage: repos.productMediaStorage,
        maxImages: TELEGRAM_MAX_MEDIA_GROUP_IMAGES,
      }).catch((error) => {
        console.error(`Media cache failed for ${product.id}:`, error);
      });
    }

    res.json({
      ...result,
      products: persisted.map(toApiProduct),
    });
  } catch (error) {
    if (error instanceof SheinClientError || error instanceof SheinParseError) {
      const status =
        error.code === "invalid_url" || error.code === "unsupported_url"
          ? 400
          : 502;
      const message =
        error.code === "invalid_url" || error.code === "unsupported_url"
          ? "Invalid URL"
          : error.code === "empty_product_list"
            ? "No products found"
            : error.code === "browser_launch_failure" ||
                error.code === "unsupported_share_type" ||
                error.code === "navigation_failure" ||
                error.code === "http_error"
              ? error.message
              : error.code === "cart_share_not_observed"
                ? "Could not load the shared cart. Use a SHEIN shared-cart link and try again."
                : error.message || "Import failed";
      res.status(status).json({ error: message, code: error.code });
      return;
    }

    console.error("Unexpected import error:", error);
    res.status(500).json({ error: "Import failed", code: "unexpected_error" });
  }
});

/**
 * GET /api/settings
 */
app.get("/api/settings", (_req, res) => {
  res.json({
    pricing: pricingSettings.get(),
    categories: categorySettings.getAll(),
    social: socialContentSettings.get(),
    tiktokBrand: tiktokBrandSettings.get(),
    tiktokFormats: TIKTOK_FORMAT_LIST,
  });
});

/**
 * PUT /api/settings/social
 * Body: SocialContentSettings fields (partial or full)
 */
app.put("/api/settings/social", async (req, res) => {
  const body = req.body ?? {};
  const social = socialContentSettings.update({
    telegramUsername:
      typeof body.telegramUsername === "string"
        ? body.telegramUsername
        : undefined,
    phone1: typeof body.phone1 === "string" ? body.phone1 : undefined,
    phone2: typeof body.phone2 === "string" ? body.phone2 : undefined,
    availableOnHandText:
      typeof body.availableOnHandText === "string"
        ? body.availableOnHandText
        : undefined,
    saleText: typeof body.saleText === "string" ? body.saleText : undefined,
    qualityText:
      typeof body.qualityText === "string" ? body.qualityText : undefined,
    closingText:
      typeof body.closingText === "string" ? body.closingText : undefined,
  });
  try {
    await persistSocialContent();
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
    return;
  }
  res.json({ social });
});

/**
 * PUT /api/settings/tiktok-brand
 */
app.put("/api/settings/tiktok-brand", async (req, res) => {
  const body = req.body ?? {};
  const brand = tiktokBrandSettings.update({
    brandName: typeof body.brandName === "string" ? body.brandName : undefined,
    watermarkEnabled:
      typeof body.watermarkEnabled === "boolean"
        ? body.watermarkEnabled
        : undefined,
    logoUrl:
      body.logoUrl === null
        ? null
        : typeof body.logoUrl === "string"
          ? body.logoUrl
          : undefined,
    primaryColor:
      typeof body.primaryColor === "string" ? body.primaryColor : undefined,
    secondaryColor:
      typeof body.secondaryColor === "string" ? body.secondaryColor : undefined,
    fontFamily:
      typeof body.fontFamily === "string" ? body.fontFamily : undefined,
  });
  try {
    await repos.tiktokBrand.save(brand);
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
    return;
  }
  res.json({ tiktokBrand: brand });
});

/**
 * PUT /api/settings/pricing
 */
app.put("/api/settings/pricing", async (req, res) => {
  const multiplier = req.body?.shipmentMultiplier;
  if (
    typeof multiplier !== "number" ||
    !Number.isFinite(multiplier) ||
    multiplier <= 0
  ) {
    res.status(400).json({
      error: "shipmentMultiplier must be a positive number",
      code: "invalid_pricing",
    });
    return;
  }
  const pricing = pricingSettings.update({ shipmentMultiplier: multiplier });
  try {
    await persistPricing();
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
    return;
  }
  res.json({ pricing });
});

/**
 * PUT /api/settings/categories
 */
app.put("/api/settings/categories", async (req, res) => {
  const categories = req.body?.categories;
  if (!Array.isArray(categories) || categories.length === 0) {
    res.status(400).json({
      error: "categories must be a non-empty array",
      code: "invalid_categories",
    });
    return;
  }
  const normalized: CategoryConfig[] = [];
  for (const raw of categories) {
    if (
      !raw ||
      typeof raw.id !== "string" ||
      !raw.id.trim() ||
      typeof raw.name !== "string" ||
      !raw.name.trim() ||
      typeof raw.enabled !== "boolean" ||
      typeof raw.fee !== "number" ||
      !Number.isFinite(raw.fee) ||
      raw.fee < 0
    ) {
      res.status(400).json({
        error: "Invalid category entry",
        code: "invalid_categories",
      });
      return;
    }
    normalized.push({
      id: raw.id.trim(),
      name: raw.name.trim(),
      enabled: raw.enabled,
      fee: raw.fee,
    });
  }
  const updated = categorySettings.replaceAll(normalized);
  try {
    await persistCategories();
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
    return;
  }
  res.json({ categories: updated });
});

/**
 * POST /api/settings/categories
 */
app.post("/api/settings/categories", async (req, res) => {
  try {
    const created = categorySettings.add({
      name: String(req.body?.name ?? ""),
      fee: typeof req.body?.fee === "number" ? req.body.fee : 0,
      enabled:
        typeof req.body?.enabled === "boolean" ? req.body.enabled : true,
    });
    await persistCategories();
    res.status(201).json({ category: created });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes("Database unavailable") ||
        error.message.includes("not saved"))
    ) {
      const mapped = mapDbError(error);
      res.status(mapped.status).json({
        error: mapped.message,
        code: mapped.code,
      });
      return;
    }
    res.status(400).json({
      error: error instanceof Error ? error.message : "Invalid category",
      code: "invalid_category",
    });
  }
});

/**
 * PATCH /api/settings/categories/:id
 */
app.patch("/api/settings/categories/:id", async (req, res) => {
  try {
    const updated = categorySettings.update(req.params.id, {
      name: req.body?.name,
      fee: req.body?.fee,
      enabled: req.body?.enabled,
    });
    await persistCategories();
    res.json({ category: updated });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes("Database unavailable") ||
        error.message.includes("not saved"))
    ) {
      const mapped = mapDbError(error);
      res.status(mapped.status).json({
        error: mapped.message,
        code: mapped.code,
      });
      return;
    }
    res.status(400).json({
      error: error instanceof Error ? error.message : "Invalid category",
      code: "invalid_category",
    });
  }
});

/**
 * DELETE /api/settings/categories/:id
 */
app.delete("/api/settings/categories/:id", async (req, res) => {
  try {
    const assigned = Array.isArray(req.body?.assignedCategoryIds)
      ? req.body.assignedCategoryIds.filter(
          (value: unknown): value is string => typeof value === "string",
        )
      : [];
    categorySettings.remove(req.params.id, assigned);
    await persistCategories();
    res.json({ ok: true, categories: categorySettings.getAll() });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes("Database unavailable") ||
        error.message.includes("not saved"))
    ) {
      const mapped = mapDbError(error);
      res.status(mapped.status).json({
        error: mapped.message,
        code: mapped.code,
      });
      return;
    }
    res.status(400).json({
      error: error instanceof Error ? error.message : "Cannot delete category",
      code: "category_in_use",
    });
  }
});

/**
 * POST /api/price
 */
app.post("/api/price", (req, res) => {
  const { sourcePrice, category } = req.body ?? {};
  if (!isProductCategory(category)) {
    res.status(400).json({
      error: "Invalid category",
      code: "invalid_category",
      landedCost: null,
      calculatedPrice: null,
    });
    return;
  }

  const landedCost = calculateLandedCost(sourcePrice, category);
  if (landedCost === null) {
    res.status(400).json({
      error: "Invalid price",
      code: "invalid_price",
      landedCost: null,
      calculatedPrice: null,
    });
    return;
  }

  const categoryId = resolveCategoryId(category);
  res.json({
    landedCost,
    calculatedPrice: landedCost,
    category: categoryId ?? category,
  });
});

/**
 * POST /api/classify
 */
app.post("/api/classify", async (req, res) => {
  const parsed = classifyProductInputSchema.safeParse(req.body?.product);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid product payload",
      code: "invalid_product",
    });
    return;
  }

  try {
    const result = await classifier.classifyProduct(parsed.data, {
      enabledCategories: categorySettings.getEnabled(),
    });
    res.json(result);
  } catch (error) {
    if (error instanceof ClassificationError) {
      const status =
        error.code === "missing_api_key" ||
        error.code === "provider_unavailable" ||
        error.code === "model_unavailable"
          ? 503
          : error.code === "rate_limit"
            ? 429
            : error.code === "timeout"
              ? 504
              : error.code === "auth_error"
                ? 401
                : 502;
      res.status(status).json({
        error: error.message,
        code: error.code,
      });
      return;
    }

    console.error("Unexpected classify error:", error);
    res.status(500).json({
      error: "Classification failed",
      code: "unexpected_error",
    });
  }
});

/**
 * POST /api/generate-content
 */
app.post("/api/generate-content", async (req, res) => {
  const parsed = generateContentInputSchema.safeParse(req.body?.product);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid product payload",
      code: "invalid_product",
      detail: parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "product"}: ${issue.message}`)
        .join("; "),
    });
    return;
  }

  try {
    const result = await contentGenerator.generateContent(parsed.data);
    res.json(result);
  } catch (error) {
    if (error instanceof ContentGenerationError) {
      const status =
        error.code === "missing_api_key" ||
        error.code === "provider_unavailable" ||
        error.code === "model_unavailable"
          ? 503
          : error.code === "rate_limit"
            ? 429
            : error.code === "timeout"
              ? 504
              : error.code === "auth_error"
                ? 401
                : 502;
      res.status(status).json({
        error: error.message,
        code: error.code,
      });
      return;
    }

    console.error("Unexpected generate-content error:", error);
    res.status(500).json({
      error: "Unable to generate content. Please try again.",
      code: "unexpected_error",
    });
  }
});

/**
 * POST /api/telegram/publish
 */
app.post("/api/telegram/publish", async (req, res) => {
  const parsed = telegramPublishRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => i.message).join("; ");
    const captionIssue = parsed.error.issues.some((i) =>
      i.path.includes("caption"),
    );
    res.status(400).json({
      error: captionIssue
        ? "Caption is required and must be 1–1024 characters."
        : "Invalid publish request",
      code: "invalid_request",
      detail: issues,
    });
    return;
  }

  const { product, approvalStatus, caption } = parsed.data;

  if (approvalStatus !== "approved") {
    res.status(403).json({
      error: "Only approved products can be posted to Telegram.",
      code: "not_approved",
    });
    return;
  }

  const imageUrls = await resolvePublishableImages(
    product,
    TELEGRAM_MAX_MEDIA_GROUP_IMAGES,
  );
  if (imageUrls.length === 0) {
    res.status(400).json({
      error: "No usable product images",
      code: "missing_image",
    });
    return;
  }

  try {
    const result =
      imageUrls.length === 1
        ? await telegramClient.sendPhotoWithCaption({
            imageUrl: imageUrls[0],
            caption,
          })
        : await telegramClient.sendMediaGroup({
            imageUrls,
            caption,
          });

    const telegramPost = {
      status: "posted" as const,
      messageId: result.messageId,
      messageIds: result.messageIds ?? [result.messageId],
      mediaGroupId: result.mediaGroupId ?? null,
      chatId: result.chatId,
    };

    try {
      await repos.products.update(product.id, {
        published: true,
        postingStatus: "posted",
        telegramPost,
      });
    } catch (persistError) {
      console.error(
        "Telegram succeeded but product persistence failed:",
        persistError,
      );
      const mapped = mapDbError(persistError);
      res.status(mapped.status).json({
        error:
          "Telegram post succeeded but database update failed. Refresh and verify publish status.",
        code: mapped.code,
        telegram: {
          ok: true,
          messageId: result.messageId,
          chatId: result.chatId,
          messageIds: result.messageIds ?? [result.messageId],
          mediaGroupId: result.mediaGroupId ?? null,
        },
      });
      return;
    }

    await recordEventSafe(repos, product.id, "published", {
      messageId: result.messageId,
      mediaGroupId: result.mediaGroupId ?? null,
    });

    res.json({
      ok: true,
      messageId: result.messageId,
      chatId: result.chatId,
      messageIds: result.messageIds ?? [result.messageId],
      mediaGroupId: result.mediaGroupId ?? null,
    });
  } catch (error) {
    if (error instanceof TelegramError) {
      await recordEventSafe(repos, product.id, "publish_failed", {
        code: error.code,
        message: error.message,
      });
      try {
        await repos.products.update(product.id, {
          published: false,
          postingStatus: "failed",
        });
      } catch (persistError) {
        console.error("Failed to persist publish_failed state:", persistError);
      }

      if (
        error.code === "missing_bot_token" ||
        error.code === "missing_channel_id"
      ) {
        res.status(500).json({
          error: "Telegram is not configured on the server.",
          code: error.code,
        });
        return;
      }
      if (
        error.code === "missing_image" ||
        error.code === "empty_caption" ||
        error.code === "too_many_images"
      ) {
        res.status(400).json({
          error: error.message,
          code: error.code,
        });
        return;
      }
      res.status(502).json({
        error: "Unable to post to Telegram. Please try again.",
        code: error.code,
        detail: error.message,
      });
      return;
    }

    console.error("Unexpected telegram publish error:", error);
    res.status(500).json({
      error: "Unable to post to Telegram. Please try again.",
      code: "unexpected_error",
    });
  }
});

/**
 * POST /api/instagram/publish
 * Publishes the exact edited caption + selected images to Instagram.
 * Does not regenerate AI content. Does not modify Telegram state.
 */
app.post("/api/instagram/publish", async (req, res) => {
  const parsed = instagramPublishRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => i.message).join("; ");
    const captionIssue = parsed.error.issues.some((i) =>
      i.path.includes("caption"),
    );
    res.status(400).json({
      error: captionIssue
        ? "Caption is required and must be 1–2200 characters."
        : "Invalid publish request",
      code: "invalid_request",
      detail: issues,
    });
    return;
  }

  try {
    const imageUrls = await resolvePublishableImages(
      parsed.data.product,
      INSTAGRAM_MAX_CAROUSEL_IMAGES,
    );
    if (imageUrls.length === 0) {
      res.status(400).json({
        error: "No usable product images",
        code: "missing_image",
      });
      return;
    }

    const result = await publishProductToInstagram({
      request: parsed.data,
      client: instagramClient,
      products: repos.products,
      events: repos.events,
      imageUrls,
      recordEventSafe: (productId, eventType, metadata) =>
        recordEventSafe(repos, productId, eventType, metadata),
    });

    res.json({
      ok: true,
      mediaId: result.mediaId,
      creationId: result.creationId ?? null,
      imageCount: result.imageCount,
      mode: result.mode,
    });
  } catch (error) {
    if (error instanceof InstagramError) {
      if (error.code === "not_approved") {
        res.status(403).json({
          error: error.message,
          code: error.code,
        });
        return;
      }
      if (
        error.code === "missing_access_token" ||
        error.code === "missing_account_id"
      ) {
        res.status(500).json({
          error: "Instagram is not configured on the server.",
          code: error.code,
        });
        return;
      }
      if (
        error.code === "missing_image" ||
        error.code === "empty_caption" ||
        error.code === "caption_too_long" ||
        error.code === "too_many_images" ||
        error.code === "invalid_request"
      ) {
        res.status(400).json({
          error: error.message,
          code: error.code,
        });
        return;
      }
      res.status(502).json({
        error: error.message,
        code: error.code,
      });
      return;
    }

    console.error("Unexpected Instagram publish error:", error);
    res.status(500).json({
      error: "Unable to post to Instagram. Please try again.",
      code: "unexpected_error",
    });
  }
});

const tiktokGenerateBodySchema = z.object({
  productIds: z.array(z.string().min(1)).min(1).max(8),
  formatPreference: z
    .union([tikTokFormatIdSchema, z.literal("ai_choose")])
    .optional()
    .default("ai_choose"),
  tone: tikTokToneSchema.optional().default(DEFAULT_TIKTOK_TONE),
});

function parseSlidePatch(raw: unknown): TikTokSlide[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const slides: TikTokSlide[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.headline !== "string") {
      continue;
    }
    const role = row.role;
    if (
      role !== "hook" &&
      role !== "product" &&
      role !== "cta" &&
      role !== "grid"
    ) {
      continue;
    }
    slides.push({
      id: row.id,
      imageUrl: typeof row.imageUrl === "string" ? row.imageUrl : null,
      headline: row.headline,
      subheadline: typeof row.subheadline === "string" ? row.subheadline : "",
      productId:
        typeof row.productId === "string" || row.productId === null
          ? (row.productId as string | null)
          : null,
      role,
      label:
        typeof row.label === "string" || row.label === null
          ? (row.label as string | null)
          : null,
      productImageUrl:
        typeof row.productImageUrl === "string" || row.productImageUrl === null
          ? (row.productImageUrl as string | null)
          : null,
    });
  }
  return slides.length > 0 ? slides : undefined;
}

/**
 * GET /api/tiktok/formats
 */
app.get("/api/tiktok/formats", (_req, res) => {
  res.json({
    formats: TIKTOK_FORMAT_LIST,
    tones: [...TIKTOK_TONES],
    defaultTone: DEFAULT_TIKTOK_TONE,
  });
});

/**
 * GET /api/tiktok/content
 */
app.get("/api/tiktok/content", async (_req, res) => {
  try {
    const contents = await repos.tiktokContent.list();
    res.json({ contents });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * GET /api/tiktok/content/usage
 * Informational recent-product usage warnings for selected products.
 */
app.get("/api/tiktok/content/usage", async (req, res) => {
  try {
    const raw = typeof req.query.productIds === "string" ? req.query.productIds : "";
    const productIds = raw
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    const contents = await repos.tiktokContent.list();
    const warnings = findRecentProductUsage(contents, productIds);
    res.json({ warnings });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * GET /api/tiktok/content/:id
 */
app.get("/api/tiktok/content/:id", async (req, res) => {
  try {
    const content = await repos.tiktokContent.getById(req.params.id);
    if (!content) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    res.json({ content });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * POST /api/tiktok/content/generate
 * AI concept + deterministic slide render + save as draft.
 */
app.post("/api/tiktok/content/generate", async (req, res) => {
  const parsed = tiktokGenerateBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid generate request",
      code: "invalid_request",
      detail: parsed.error.issues.map((i) => i.message).join("; "),
    });
    return;
  }

  try {
    const products: PersistedProduct[] = [];
    for (const id of parsed.data.productIds) {
      const product = await repos.products.getById(id);
      if (!product) {
        res.status(404).json({
          error: `Product "${id}" not found.`,
          code: "not_found",
        });
        return;
      }
      products.push(product);
    }

    const existingContents = await repos.tiktokContent.list();
    const usageWarnings = findRecentProductUsage(
      existingContents,
      parsed.data.productIds,
    );

    const content = await generateTikTokDraft({
      products: products.map(toTikTokProductRef),
      approvalStatuses: Object.fromEntries(
        products.map((p) => [p.id, p.approvalStatus]),
      ),
      formatPreference: parsed.data.formatPreference,
      tone: parsed.data.tone,
      conceptGenerator: tiktokConceptGenerator,
      contentRepo: repos.tiktokContent,
      brand: tiktokBrandSettings.get(),
      storage: repos.tiktokStorage,
    });

    res.json({ content, usageWarnings });
  } catch (error) {
    if (error instanceof TikTokConceptError) {
      const status =
        error.code === "not_approved"
          ? 403
          : error.code === "invalid_product_count"
            ? 400
            : error.code === "missing_api_key"
              ? 500
              : 502;
      res.status(status).json({ error: error.message, code: error.code });
      return;
    }
    console.error("TikTok generate error:", error);
    res.status(500).json({
      error: "Unable to generate TikTok content. Please try again.",
      code: "unexpected_error",
    });
  }
});

/**
 * POST /api/tiktok/content/render
 * Re-render slides from edited hook/description/cta (no AI).
 */
app.post("/api/tiktok/content/render", async (req, res) => {
  const id = typeof req.body?.id === "string" ? req.body.id : "";
  if (!id) {
    res.status(400).json({ error: "id is required", code: "invalid_request" });
    return;
  }
  try {
    const existing = await repos.tiktokContent.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    const content = await reRenderTikTokContent({
      content: existing,
      brand: tiktokBrandSettings.get(),
      contentRepo: repos.tiktokContent,
      storage: repos.tiktokStorage,
    });
    res.json({ content });
  } catch (error) {
    console.error("TikTok render error:", error);
    res.status(500).json({
      error: "Unable to render TikTok slides. Please try again.",
      code: "unexpected_error",
    });
  }
});

/**
 * POST /api/tiktok/content
 * Save / upsert edited fields (mark ready optional).
 */
app.post("/api/tiktok/content", async (req, res) => {
  const body = req.body ?? {};
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) {
    res.status(400).json({ error: "id is required", code: "invalid_request" });
    return;
  }
  try {
    const existing = await repos.tiktokContent.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    const patch: {
      hook?: string;
      description?: string;
      cta?: string;
      status?: TikTokContentStatus;
      slides?: TikTokSlide[];
      exportedAt?: string | null;
      postedAt?: string | null;
      tone?: TikTokTone;
    } = {};
    if (typeof body.hook === "string") {
      patch.hook = body.hook;
    }
    if (typeof body.description === "string") {
      patch.description = body.description;
    }
    if (typeof body.cta === "string") {
      patch.cta = body.cta;
    }
    const slides = parseSlidePatch(body.slides);
    if (slides) {
      patch.slides = slides;
    }
    if (isTikTokContentStatus(body.status)) {
      Object.assign(patch, buildStatusTransitionPatch(existing.status, body.status));
    }
    let content = await repos.tiktokContent.update(id, patch);

    const textChanged =
      (patch.hook !== undefined && patch.hook !== existing.hook) ||
      (patch.description !== undefined &&
        patch.description !== existing.description) ||
      (patch.cta !== undefined && patch.cta !== existing.cta) ||
      Boolean(patch.slides);

    if (textChanged) {
      content = await reRenderTikTokContent({
        content,
        brand: tiktokBrandSettings.get(),
        contentRepo: repos.tiktokContent,
        storage: repos.tiktokStorage,
      });
    }

    res.json({ content });
  } catch (error) {
    if (error instanceof TikTokStatusError) {
      res.status(400).json({ error: error.message, code: error.code });
      return;
    }
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * PATCH /api/tiktok/content/:id
 */
app.patch("/api/tiktok/content/:id", async (req, res) => {
  const body = { ...(req.body ?? {}), id: req.params.id };
  try {
    const existing = await repos.tiktokContent.getById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    const patch: {
      hook?: string;
      description?: string;
      cta?: string;
      status?: TikTokContentStatus;
      slides?: TikTokSlide[];
      exportedAt?: string | null;
      postedAt?: string | null;
      tone?: TikTokTone;
    } = {};
    if (typeof body.hook === "string") {
      patch.hook = body.hook;
    }
    if (typeof body.description === "string") {
      patch.description = body.description;
    }
    if (typeof body.cta === "string") {
      patch.cta = body.cta;
    }
    const slides = parseSlidePatch(body.slides);
    if (slides) {
      patch.slides = slides;
    }
    if (isTikTokContentStatus(body.status)) {
      Object.assign(
        patch,
        buildStatusTransitionPatch(existing.status, body.status),
      );
    }

    const regenerate = Boolean(body.regenerate);
    if (regenerate) {
      const rawPref = body.formatPreference;
      const formatPreference =
        rawPref === "ai_choose" ||
        (typeof rawPref === "string" && getTikTokFormat(rawPref))
          ? (rawPref as "ai_choose" | import("./tiktok/formats.js").TikTokFormatId)
          : existing.format;
      const tone =
        typeof body.tone === "string" &&
        (TIKTOK_TONES as readonly string[]).includes(body.tone)
          ? (body.tone as TikTokTone)
          : existing.tone;
      const content = await regenerateTikTokContent({
        content: existing,
        formatPreference,
        tone,
        conceptGenerator: tiktokConceptGenerator,
        contentRepo: repos.tiktokContent,
        brand: tiktokBrandSettings.get(),
        storage: repos.tiktokStorage,
      });
      res.json({ content });
      return;
    }

    let content = await repos.tiktokContent.update(req.params.id, patch);
    const textChanged =
      (patch.hook !== undefined && patch.hook !== existing.hook) ||
      (patch.description !== undefined &&
        patch.description !== existing.description) ||
      (patch.cta !== undefined && patch.cta !== existing.cta) ||
      Boolean(patch.slides);
    if (textChanged) {
      content = await reRenderTikTokContent({
        content,
        brand: tiktokBrandSettings.get(),
        contentRepo: repos.tiktokContent,
        storage: repos.tiktokStorage,
      });
    }
    res.json({ content });
  } catch (error) {
    if (error instanceof TikTokStatusError) {
      res.status(400).json({ error: error.message, code: error.code });
      return;
    }
    if (error instanceof TikTokConceptError) {
      res.status(502).json({ error: error.message, code: error.code });
      return;
    }
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * DELETE /api/tiktok/content/:id
 */
app.delete("/api/tiktok/content/:id", async (req, res) => {
  try {
    await repos.tiktokStorage.deleteContentAssets(req.params.id);
    await repos.tiktokContent.delete(req.params.id);
    res.json({ ok: true });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * GET /api/tiktok/content/:id/export.zip
 * Marks content as exported only after a successful ZIP is built.
 */
app.get("/api/tiktok/content/:id/export.zip", async (req, res) => {
  try {
    const content = await repos.tiktokContent.getById(req.params.id);
    if (!content) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    const files: { name: string; data: Buffer }[] = [];
    for (let i = 0; i < content.slides.length; i += 1) {
      const slide = content.slides[i];
      const storagePath = `${content.id}/${slide.id}.png`;
      const png = await repos.tiktokStorage.getSlidePng(storagePath);
      if (png) {
        files.push({ name: `slide-${i + 1}.png`, data: png });
      }
    }
    if (files.length === 0) {
      res.status(404).json({
        error: "No rendered slides available for export.",
        code: "missing_assets",
      });
      return;
    }
    const zip = createZipArchive(files);

    // Mark exported only after successful ZIP generation.
    for (const statusPatch of patchesForSuccessfulExport(content.status)) {
      await repos.tiktokContent.update(content.id, statusPatch);
    }

    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="tiktok-${content.id.slice(0, 8)}.zip"`,
    );
    res.send(zip);
  } catch (error) {
    console.error("TikTok export error:", error);
    res.status(500).json({
      error: "Unable to export TikTok slides.",
      code: "unexpected_error",
    });
  }
});

const tiktokPlanCreateSchema = z.object({
  productIds: z
    .array(z.string().min(1))
    .min(PLAN_MIN_PRODUCTS)
    .max(PLAN_MAX_PRODUCTS),
  requestedPostCount: z
    .number()
    .int()
    .min(PLAN_MIN_POSTS)
    .max(PLAN_MAX_POSTS)
    .optional()
    .default(PLAN_DEFAULT_POSTS),
});

/**
 * GET /api/tiktok/plans
 */
app.get("/api/tiktok/plans", async (_req, res) => {
  try {
    const plans = await repos.tiktokPlans.list();
    res.json({ plans, aiProvider: getAiProvider() });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * GET /api/tiktok/plans/:id
 */
app.get("/api/tiktok/plans/:id", async (req, res) => {
  try {
    const plan = await repos.tiktokPlans.getById(req.params.id);
    if (!plan) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    res.json({ plan, aiProvider: getAiProvider() });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * POST /api/tiktok/plans
 * Create a content plan via AI.
 */
app.post("/api/tiktok/plans", async (req, res) => {
  const parsed = tiktokPlanCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    const tooMany = (req.body?.productIds?.length ?? 0) > PLAN_MAX_PRODUCTS;
    res.status(400).json({
      error: tooMany
        ? `Please select ${PLAN_MAX_PRODUCTS} products or fewer for one content plan.`
        : "Invalid plan request",
      code: "invalid_request",
      detail: parsed.error.issues.map((i) => i.message).join("; "),
    });
    return;
  }

  try {
    const products: PersistedProduct[] = [];
    for (const id of parsed.data.productIds) {
      const product = await repos.products.getById(id);
      if (!product) {
        res.status(404).json({
          error: `Product "${id}" not found.`,
          code: "not_found",
        });
        return;
      }
      products.push(product);
    }

    const plan = await createTikTokContentPlan({
      products,
      requestedPostCount: parsed.data.requestedPostCount,
      planGenerator: tiktokPlanGenerator,
      contentRepo: repos.tiktokContent,
      planRepo: repos.tiktokPlans,
    });

    const usageWarnings = findRecentProductUsage(
      await repos.tiktokContent.list(),
      parsed.data.productIds,
    );

    res.json({
      plan,
      usageWarnings,
      aiProvider: getAiProvider(),
      productLabels: Object.fromEntries(
        products.map((p) => [
          p.id,
          planProductDisplayName({
            id: p.id,
            name: p.name,
            category: p.finalCategory ?? p.category,
            colors: p.colors,
            sizes: p.sizes,
          }),
        ]),
      ),
    });
  } catch (error) {
    if (error instanceof TikTokConceptError) {
      const status =
        error.code === "not_approved"
          ? 403
          : error.code === "invalid_product_count"
            ? 400
            : error.code === "missing_api_key"
              ? 500
              : 502;
      res.status(status).json({ error: error.message, code: error.code });
      return;
    }
    console.error("TikTok plan create error:", error);
    res.status(500).json({
      error: "Unable to create content plan. Please try again.",
      code: "unexpected_error",
    });
  }
});

/**
 * PATCH /api/tiktok/plans/:id
 * Update plan posts / status / archive.
 */
app.patch("/api/tiktok/plans/:id", async (req, res) => {
  try {
    const existing = await repos.tiktokPlans.getById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    const body = req.body ?? {};
    const patch: {
      status?: typeof existing.status;
      posts?: TikTokPlanItem[];
      archivedAt?: string | null;
    } = {};

    if (
      body.status === "draft" ||
      body.status === "ready" ||
      body.status === "generating" ||
      body.status === "archived"
    ) {
      patch.status = body.status;
      if (body.status === "archived") {
        patch.archivedAt = new Date().toISOString();
      }
    }

    if (Array.isArray(body.posts)) {
      const posts: TikTokPlanItem[] = [];
      for (const raw of body.posts) {
        if (!raw || typeof raw !== "object") continue;
        const row = raw as Record<string, unknown>;
        if (typeof row.id !== "string" || typeof row.format !== "string") {
          continue;
        }
        if (!getTikTokFormat(row.format)) {
          res.status(400).json({
            error: `Unsupported format "${row.format}".`,
            code: "unsupported_format",
          });
          return;
        }
        const productIds = Array.isArray(row.productIds)
          ? row.productIds.filter((id): id is string => typeof id === "string")
          : [];
        let format = row.format as TikTokPlanItem["format"];
        try {
          format = coerceFormatForProductCount(
            format,
            productIds.length,
          );
        } catch {
          res.status(400).json({
            error: `No TikTok format supports ${productIds.length} products.`,
            code: "invalid_product_count",
          });
          return;
        }
        posts.push({
          id: row.id,
          label:
            typeof row.label === "string"
              ? row.label
              : `Post ${posts.length + 1}`,
          format,
          productIds,
          hook: typeof row.hook === "string" ? row.hook : "",
          reason: typeof row.reason === "string" ? row.reason : "",
          preferredDay:
            typeof row.preferredDay === "string" ? row.preferredDay : null,
          status:
            row.status === "waiting" ||
            row.status === "generating" ||
            row.status === "complete" ||
            row.status === "failed" ||
            row.status === "planned"
              ? row.status
              : "planned",
          generatedContentId:
            typeof row.generatedContentId === "string"
              ? row.generatedContentId
              : null,
          error: typeof row.error === "string" ? row.error : null,
        });
      }
      // Relabel Post 1..N
      patch.posts = posts.map((p, i) => ({
        ...p,
        label: `Post ${i + 1}`,
      }));
    }

    const plan = await repos.tiktokPlans.update(req.params.id, patch);
    res.json({ plan });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * DELETE /api/tiktok/plans/:id
 */
app.delete("/api/tiktok/plans/:id", async (req, res) => {
  try {
    await repos.tiktokPlans.delete(req.params.id);
    res.json({ ok: true });
  } catch (error) {
    const mapped = mapDbError(error);
    res.status(mapped.status).json({
      error: mapped.message,
      code: mapped.code,
    });
  }
});

/**
 * POST /api/tiktok/plans/:id/items/:itemId/generate
 */
app.post("/api/tiktok/plans/:id/items/:itemId/generate", async (req, res) => {
  try {
    const plan = await repos.tiktokPlans.getById(req.params.id);
    if (!plan) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    const item = plan.posts.find((p) => p.id === req.params.itemId);
    if (!item) {
      res.status(404).json({ error: "Plan item not found", code: "not_found" });
      return;
    }

    const productsById = new Map<string, PersistedProduct>();
    for (const productId of item.productIds) {
      const product = await repos.products.getById(productId);
      if (!product) {
        res.status(404).json({
          error: `Product "${productId}" not found.`,
          code: "not_found",
        });
        return;
      }
      productsById.set(productId, product);
    }

    const tone =
      typeof req.body?.tone === "string" &&
      (TIKTOK_TONES as readonly string[]).includes(req.body.tone)
        ? (req.body.tone as TikTokTone)
        : undefined;

    const { plan: nextPlan, content } = await generatePostFromPlanItem({
      plan,
      itemId: item.id,
      productsById,
      conceptGenerator: tiktokConceptGenerator,
      contentRepo: repos.tiktokContent,
      planRepo: repos.tiktokPlans,
      brand: tiktokBrandSettings.get(),
      storage: repos.tiktokStorage,
      tone,
    });

    res.json({ plan: nextPlan, content });
  } catch (error) {
    if (error instanceof TikTokConceptError) {
      res.status(502).json({ error: error.message, code: error.code });
      return;
    }
    console.error("TikTok plan item generate error:", error);
    res.status(500).json({
      error: "Unable to generate TikTok content. Please try again.",
      code: "unexpected_error",
    });
  }
});

/**
 * POST /api/tiktok/plans/:id/generate-all
 * Body: { itemIds?: string[] } — defaults to incomplete planned items.
 */
app.post("/api/tiktok/plans/:id/generate-all", async (req, res) => {
  try {
    const plan = await repos.tiktokPlans.getById(req.params.id);
    if (!plan) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }

    const requestedIds = Array.isArray(req.body?.itemIds)
      ? req.body.itemIds.filter((id: unknown): id is string => typeof id === "string")
      : plan.posts
          .filter((p) => !p.generatedContentId && p.status !== "complete")
          .map((p) => p.id);

    const allProductIds = [
      ...new Set(
        plan.posts
          .filter((p) => requestedIds.includes(p.id))
          .flatMap((p) => p.productIds),
      ),
    ];
    const productsById = new Map<string, PersistedProduct>();
    for (const productId of allProductIds) {
      const product = await repos.products.getById(productId);
      if (!product) {
        res.status(404).json({
          error: `Product "${productId}" not found.`,
          code: "not_found",
        });
        return;
      }
      productsById.set(productId, product);
    }

    const tone =
      typeof req.body?.tone === "string" &&
      (TIKTOK_TONES as readonly string[]).includes(req.body.tone)
        ? (req.body.tone as TikTokTone)
        : undefined;

    const { plan: nextPlan, results } = await generateAllPlanItems({
      plan,
      itemIds: requestedIds,
      productsById,
      conceptGenerator: tiktokConceptGenerator,
      contentRepo: repos.tiktokContent,
      planRepo: repos.tiktokPlans,
      brand: tiktokBrandSettings.get(),
      storage: repos.tiktokStorage,
      tone,
    });

    res.json({ plan: nextPlan, results });
  } catch (error) {
    console.error("TikTok plan generate-all error:", error);
    res.status(500).json({
      error: "Unable to generate planned posts. Please try again.",
      code: "unexpected_error",
    });
  }
});

/**
 * GET /api/tiktok/assets/:contentId/:filename
 * Serves locally stored rendered slides (memory/dev mode).
 */
app.get("/api/tiktok/assets/:contentId/:filename", async (req, res) => {
  const contentId = req.params.contentId.replace(/[^a-zA-Z0-9_-]/g, "");
  const filename = req.params.filename.replace(/[^a-zA-Z0-9._-]/g, "");
  if (!contentId || !filename.endsWith(".png")) {
    res.status(400).json({ error: "Invalid asset path", code: "invalid_request" });
    return;
  }
  const png = await repos.tiktokStorage.getSlidePng(`${contentId}/${filename}`);
  if (!png) {
    res.status(404).json({ error: "Not found", code: "not_found" });
    return;
  }
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(png);
});

/**
 * GET /api/product-media/products/:productId/:filename
 * Serves locally cached product images (memory/dev mode).
 */
app.get(
  "/api/product-media/products/:productId/:filename",
  async (req, res) => {
    const productId = req.params.productId.replace(/[^a-zA-Z0-9_-]/g, "");
    const filename = req.params.filename.replace(/[^a-zA-Z0-9._-]/g, "");
    if (!productId || !filename) {
      res.status(400).json({ error: "Invalid asset path", code: "invalid_request" });
      return;
    }
    const storage = repos.productMediaStorage;
    if (!(storage instanceof LocalProductMediaStorage)) {
      res.status(404).json({ error: "Not found", code: "not_found" });
      return;
    }
    const buffer = await storage.read(`products/${productId}/${filename}`);
    if (!buffer) {
      res.status(404).json({ error: "Image unavailable", code: "not_found" });
      return;
    }
    const lower = filename.toLowerCase();
    const contentType = lower.endsWith(".png")
      ? "image/png"
      : lower.endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(buffer);
  },
);

/**
 * GET /api/platforms/status
 * Connection status for Dashboard (never exposes tokens).
 */
app.get("/api/platforms/status", (_req, res) => {
  const telegramConfigured = Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() &&
      process.env.TELEGRAM_CHANNEL_ID?.trim(),
  );
  res.json({
    telegram: {
      configured: telegramConfigured,
      status: telegramConfigured ? "connected" : "not_connected",
    },
    instagram: {
      configured: isInstagramConfigured(),
      status: isInstagramConfigured() ? "connected" : "not_connected",
      businessAccountIdHint: getInstagramAccountIdHint(),
    },
    tiktok: {
      configured: true,
      status: "manual_export",
      note: "TikTok uses Studio → ZIP → manual post.",
    },
  });
});

async function start(): Promise<void> {
  try {
    await bootstrapPersistence(repos);
    console.log(
      `Persistence mode: ${repos.persistenceMode}` +
        (repos.persistenceMode === "memory"
          ? " (set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for durable storage)"
          : ""),
    );
  } catch (error) {
    console.error("Failed to bootstrap persistence:", error);
    if (repos.persistenceMode === "supabase") {
      process.exit(1);
    }
  }

  app.listen(PORT, () => {
    console.log(`SHEIN importer API listening on http://localhost:${PORT}`);
  });
}

void start();
