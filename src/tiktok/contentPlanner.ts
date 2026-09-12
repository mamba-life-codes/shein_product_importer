import { randomUUID } from "node:crypto";
import type { AITikTokPlanGenerator } from "../ai/AITikTokPlanGenerator.js";
import type { AITikTokConceptGenerator } from "../ai/AITikTokConceptGenerator.js";
import { TikTokConceptError } from "../ai/TikTokConceptError.js";
import { getAiProvider } from "../ai/config.js";
import type { TikTokContentRepository } from "../repositories/tiktokTypes.js";
import type { TikTokContentPlanRepository } from "../repositories/tiktokPlanTypes.js";
import { findRecentProductUsage } from "./recentUsage.js";
import {
  generateTikTokDraft,
  toTikTokProductRef,
} from "./generateContent.js";
import type { RenderSlideFn } from "./renderer/TikTokSlideRenderer.js";
import type { TikTokAssetStorage } from "./storage/TikTokAssetStorage.js";
import type { TikTokBrandSettings, TikTokContent, TikTokTone } from "./types.js";
import {
  PLAN_BATCH_CONCURRENCY,
  PLAN_DEFAULT_POSTS,
  PLAN_MAX_POSTS,
  PLAN_MAX_PRODUCTS,
  PLAN_MIN_POSTS,
  PLAN_MIN_PRODUCTS,
  type TikTokContentPlan,
  type TikTokPlanItem,
} from "./planTypes.js";
import { getTikTokFormat } from "./formats.js";
import { coerceFormatForProductCount } from "./formats.js";
import { resolveMarketingTitle } from "../products/MarketingTitle.js";

export function assertPlanProductBounds(count: number): void {
  if (count < PLAN_MIN_PRODUCTS) {
    throw new TikTokConceptError(
      "invalid_product_count",
      `Select at least ${PLAN_MIN_PRODUCTS} products for a content plan.`,
    );
  }
  if (count > PLAN_MAX_PRODUCTS) {
    throw new TikTokConceptError(
      "invalid_product_count",
      `Please select ${PLAN_MAX_PRODUCTS} products or fewer for one content plan.`,
    );
  }
}

export function normalizeRequestedPostCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < PLAN_MIN_POSTS || n > PLAN_MAX_POSTS) {
    return PLAN_DEFAULT_POSTS;
  }
  return n;
}

type ProductLike = {
  id: string;
  name: string;
  finalCategory?: string | null;
  category?: string | null;
  sizes?: string[];
  colors?: string[];
  primaryImage?: string | null;
  images?: string[];
  approvalStatus?: string;
};

export async function createTikTokContentPlan(input: {
  products: ProductLike[];
  requestedPostCount?: number;
  planGenerator: AITikTokPlanGenerator;
  contentRepo: TikTokContentRepository;
  planRepo: TikTokContentPlanRepository;
}): Promise<TikTokContentPlan> {
  assertPlanProductBounds(input.products.length);
  for (const product of input.products) {
    if (product.approvalStatus !== "approved") {
      throw new TikTokConceptError(
        "not_approved",
        "Only approved products can be used in the Content Planner.",
      );
    }
  }

  const requestedPostCount = normalizeRequestedPostCount(
    input.requestedPostCount,
  );
  const refs = input.products.map(toTikTokProductRef);
  const existing = await input.contentRepo.list();
  const recentFormats = await input.contentRepo.listRecentFormats(8);
  const recentConcepts = await input.contentRepo.listRecentConcepts(8);
  const usage = findRecentProductUsage(
    existing,
    refs.map((p) => p.id),
  );

  const result = await input.planGenerator.generatePlan({
    products: refs,
    requestedPostCount,
    recentFormats,
    recentConcepts,
    recentProductUsage: usage.map((u) => ({
      productId: u.productId,
      previousFormat: u.previousFormat,
      previousCreatedAt: u.previousCreatedAt,
    })),
  });

  const now = new Date().toISOString();
  const posts: TikTokPlanItem[] = result.posts.map((post, index) => ({
    id: randomUUID(),
    label: `Post ${index + 1}`,
    format: post.format,
    productIds: post.productIds,
    hook: post.hook,
    reason: post.reason,
    preferredDay: null,
    status: "planned",
    generatedContentId: null,
    error: null,
  }));

  const plan: TikTokContentPlan = {
    id: randomUUID(),
    status: "ready",
    requestedPostCount,
    selectedProductIds: refs.map((p) => p.id),
    posts,
    aiProvider: getAiProvider(),
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
  };

  return input.planRepo.create(plan);
}

/** Serialize plan JSON updates so concurrent batch workers cannot clobber posts. */
const planUpdateChains = new Map<string, Promise<void>>();

async function withPlanUpdateLock<T>(
  planId: string,
  fn: () => Promise<T>,
): Promise<T> {
  const previous = planUpdateChains.get(planId) ?? Promise.resolve();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  planUpdateChains.set(
    planId,
    previous.then(() => held),
  );
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function mergePlanItemUpdate(
  planRepo: TikTokContentPlanRepository,
  planId: string,
  itemId: string,
  itemPatch: Partial<TikTokPlanItem>,
  planPatch?: Partial<Pick<TikTokContentPlan, "status">>,
): Promise<TikTokContentPlan> {
  return withPlanUpdateLock(planId, async () => {
    const latest = await planRepo.getById(planId);
    if (!latest) {
      throw new TikTokConceptError("invalid_schema", "Plan not found.");
    }
    const posts = latest.posts.map((p) =>
      p.id === itemId ? { ...p, ...itemPatch } : p,
    );
    return planRepo.update(planId, {
      ...planPatch,
      posts,
    });
  });
}

export async function generatePostFromPlanItem(input: {
  plan: TikTokContentPlan;
  itemId: string;
  productsById: Map<string, ProductLike>;
  conceptGenerator: AITikTokConceptGenerator;
  contentRepo: TikTokContentRepository;
  planRepo: TikTokContentPlanRepository;
  brand: TikTokBrandSettings;
  storage: TikTokAssetStorage;
  tone?: TikTokTone;
  renderFn?: RenderSlideFn;
}): Promise<{ plan: TikTokContentPlan; content: TikTokContent }> {
  const latestPlan =
    (await input.planRepo.getById(input.plan.id)) ?? input.plan;
  const item = latestPlan.posts.find((p) => p.id === input.itemId);
  if (!item) {
    throw new TikTokConceptError("invalid_schema", "Plan item not found.");
  }
  if (item.generatedContentId) {
    const existing = await input.contentRepo.getById(item.generatedContentId);
    if (existing) {
      return { plan: latestPlan, content: existing };
    }
  }
  if (!getTikTokFormat(item.format)) {
    throw new TikTokConceptError("unsupported_format", "Unknown format.");
  }

  const products = item.productIds.map((id) => {
    const product = input.productsById.get(id);
    if (!product) {
      throw new TikTokConceptError(
        "invalid_schema",
        `Product "${id}" not found.`,
      );
    }
    return product;
  });

  let format = item.format;
  try {
    format = coerceFormatForProductCount(item.format, products.length);
  } catch {
    throw new TikTokConceptError(
      "invalid_product_count",
      `No TikTok format supports ${products.length} products.`,
    );
  }
  if (format !== item.format) {
    await mergePlanItemUpdate(input.planRepo, input.plan.id, item.id, {
      format,
    });
  }

  let plan = await mergePlanItemUpdate(
    input.planRepo,
    input.plan.id,
    item.id,
    { status: "generating", error: null, format },
    { status: "generating" },
  );

  try {
    let content = await generateTikTokDraft({
      products: products.map(toTikTokProductRef),
      approvalStatuses: Object.fromEntries(
        products.map((p) => [p.id, p.approvalStatus ?? "pending"]),
      ),
      formatPreference: format,
      tone: input.tone,
      conceptGenerator: input.conceptGenerator,
      contentRepo: input.contentRepo,
      brand: input.brand,
      storage: input.storage,
      renderFn: input.renderFn,
      planId: input.plan.id,
      planItemId: item.id,
    });

    // Prefer planned hook when the concept hook is empty; never fail the
    // whole generation if a follow-up patch fails (content already exists).
    if (!content.hook?.trim() && item.hook.trim()) {
      try {
        content = await input.contentRepo.update(content.id, {
          hook: item.hook,
          planId: input.plan.id,
          planItemId: item.id,
        });
      } catch (patchError) {
        console.error("TikTok plan hook patch failed:", patchError);
      }
    }

    plan = await mergePlanItemUpdate(
      input.planRepo,
      input.plan.id,
      item.id,
      {
        status: "complete",
        generatedContentId: content.id,
        error: null,
      },
      { status: "ready" },
    );

    return { plan, content };
  } catch (error) {
    const message =
      error instanceof TikTokConceptError
        ? error.message
        : "Unable to generate TikTok content. Please try again.";
    plan = await mergePlanItemUpdate(
      input.planRepo,
      input.plan.id,
      item.id,
      { status: "failed", error: message },
      { status: "ready" },
    );
    throw error;
  }
}

export async function generateAllPlanItems(input: {
  plan: TikTokContentPlan;
  itemIds: string[];
  productsById: Map<string, ProductLike>;
  conceptGenerator: AITikTokConceptGenerator;
  contentRepo: TikTokContentRepository;
  planRepo: TikTokContentPlanRepository;
  brand: TikTokBrandSettings;
  storage: TikTokAssetStorage;
  tone?: TikTokTone;
  concurrency?: number;
  renderFn?: RenderSlideFn;
}): Promise<{
  plan: TikTokContentPlan;
  results: Array<{
    itemId: string;
    ok: boolean;
    contentId?: string;
    error?: string;
  }>;
}> {
  const concurrency = input.concurrency ?? PLAN_BATCH_CONCURRENCY;
  const targets = input.itemIds.filter((id) => {
    const item = input.plan.posts.find((p) => p.id === id);
    return item && !item.generatedContentId;
  });

  let plan = await withPlanUpdateLock(input.plan.id, async () => {
    const latest =
      (await input.planRepo.getById(input.plan.id)) ?? input.plan;
    return input.planRepo.update(input.plan.id, {
      status: "generating",
      posts: latest.posts.map((p) =>
        targets.includes(p.id) ? { ...p, status: "waiting", error: null } : p,
      ),
    });
  });

  const results: Array<{
    itemId: string;
    ok: boolean;
    contentId?: string;
    error?: string;
  }> = [];

  let cursor = 0;
  let active = 0;
  let maxActive = 0;
  async function worker() {
    while (cursor < targets.length) {
      const index = cursor;
      cursor += 1;
      const itemId = targets[index];
      active += 1;
      maxActive = Math.max(maxActive, active);
      try {
        const latest = await input.planRepo.getById(plan.id);
        if (!latest) {
          results.push({ itemId, ok: false, error: "Plan not found." });
          continue;
        }
        plan = latest;
        const { plan: nextPlan, content } = await generatePostFromPlanItem({
          plan,
          itemId,
          productsById: input.productsById,
          conceptGenerator: input.conceptGenerator,
          contentRepo: input.contentRepo,
          planRepo: input.planRepo,
          brand: input.brand,
          storage: input.storage,
          tone: input.tone,
          renderFn: input.renderFn,
        });
        plan = nextPlan;
        results.push({ itemId, ok: true, contentId: content.id });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Generation failed.";
        results.push({ itemId, ok: false, error: message });
        const latest = await input.planRepo.getById(plan.id);
        if (latest) {
          plan = latest;
        }
      } finally {
        active -= 1;
      }
    }
  }

  const workers = Array.from(
    { length: Math.max(1, Math.min(concurrency, targets.length || 1)) },
    () => worker(),
  );
  await Promise.all(workers);

  // Expose peak concurrency for tests via symbol when needed; enforce limit.
  if (maxActive > concurrency) {
    throw new Error(
      `Batch concurrency exceeded limit ${concurrency} (saw ${maxActive}).`,
    );
  }

  await withPlanUpdateLock(plan.id, async () => {
    await input.planRepo.update(plan.id, { status: "ready" });
  });
  const finalPlan = (await input.planRepo.getById(plan.id)) ?? plan;

  // Rebuild results from persisted plan so UI doesn't show false failures
  // when content was created but a secondary step raced/failed.
  const reconciled = targets.map((itemId) => {
    const item = finalPlan.posts.find((p) => p.id === itemId);
    const prior = results.find((r) => r.itemId === itemId);
    if (item?.status === "complete" && item.generatedContentId) {
      return {
        itemId,
        ok: true as const,
        contentId: item.generatedContentId,
      };
    }
    if (item?.status === "failed") {
      return {
        itemId,
        ok: false as const,
        error: item.error ?? prior?.error ?? "Generation failed.",
      };
    }
    return (
      prior ?? {
        itemId,
        ok: false as const,
        error: "Generation did not complete.",
      }
    );
  });

  return { plan: finalPlan, results: reconciled };
}

export function planProductDisplayName(product: {
  id: string;
  name: string;
  category?: string | null;
  colors?: string[];
  sizes?: string[];
}): string {
  return resolveMarketingTitle({
    id: product.id,
    name: product.name,
    category: product.category ?? null,
    colors: product.colors ?? [],
    sizes: product.sizes ?? [],
  });
}
