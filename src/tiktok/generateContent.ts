import { randomUUID } from "node:crypto";
import type { AITikTokConceptGenerator } from "../ai/AITikTokConceptGenerator.js";
import type { TikTokConceptGenerateInput } from "../ai/tiktokConceptSchema.js";
import { TikTokConceptError } from "../ai/TikTokConceptError.js";
import {
  assertProductCountForFormat,
  getTikTokFormat,
  type TikTokFormatId,
} from "./formats.js";
import { buildTikTokSlides } from "./slideBuilder.js";
import {
  renderAllSlides,
  type RenderSlideFn,
} from "./renderer/TikTokSlideRenderer.js";
import type { TikTokAssetStorage } from "./storage/TikTokAssetStorage.js";
import {
  DEFAULT_TIKTOK_TONE,
  type TikTokBrandSettings,
  type TikTokContent,
  type TikTokProductRef,
  type TikTokSlide,
  type TikTokTone,
} from "./types.js";
import type { TikTokContentRepository } from "../repositories/tiktokTypes.js";

export function toTikTokProductRef(product: {
  id: string;
  name: string;
  finalCategory?: string | null;
  category?: string | null;
  sizes?: string[];
  colors?: string[];
  primaryImage?: string | null;
  images?: string[];
  approvalStatus?: string;
}): TikTokProductRef {
  return {
    id: product.id,
    name: product.name,
    category: product.finalCategory ?? product.category ?? null,
    sizes: product.sizes ?? [],
    colors: product.colors ?? [],
    primaryImage: product.primaryImage ?? null,
    images: product.images ?? [],
  };
}

export function assertApprovedProducts(
  products: { id: string; approvalStatus?: string }[],
): void {
  for (const product of products) {
    if (product.approvalStatus !== "approved") {
      throw new TikTokConceptError(
        "not_approved",
        "Only approved products can be used in TikTok Content Studio.",
      );
    }
  }
}

/**
 * Sync top-level hook/description/cta onto existing slides without rebuilding
 * product slide marketing titles (preserves manual edits).
 */
export function applyConceptTextToSlides(
  slides: TikTokSlide[],
  concept: { hook: string; description: string; cta: string },
): TikTokSlide[] {
  return slides.map((slide) => {
    if (slide.role === "hook") {
      return {
        ...slide,
        headline: concept.hook,
        subheadline: concept.description,
      };
    }
    if (slide.role === "cta") {
      return {
        ...slide,
        headline: concept.cta,
      };
    }
    return { ...slide };
  });
}

export async function generateTikTokDraft(input: {
  products: TikTokProductRef[];
  approvalStatuses: Record<string, string>;
  formatPreference: TikTokFormatId | "ai_choose";
  tone?: TikTokTone;
  conceptGenerator: AITikTokConceptGenerator;
  contentRepo: TikTokContentRepository;
  brand: TikTokBrandSettings;
  storage: TikTokAssetStorage;
  renderFn?: RenderSlideFn;
  /** Optional Content Planner link (set on create to avoid a second write). */
  planId?: string | null;
  planItemId?: string | null;
}): Promise<TikTokContent> {
  for (const product of input.products) {
    if (input.approvalStatuses[product.id] !== "approved") {
      throw new TikTokConceptError(
        "not_approved",
        "Only approved products can be used in TikTok Content Studio.",
      );
    }
  }

  const tone = input.tone ?? DEFAULT_TIKTOK_TONE;
  const recentFormats = await input.contentRepo.listRecentFormats(8);
  const recentConcepts = await input.contentRepo.listRecentConcepts(8);
  const conceptInput: TikTokConceptGenerateInput = {
    products: input.products,
    formatPreference: input.formatPreference,
    recentFormats,
    recentConcepts,
    tone,
  };

  const concept = await input.conceptGenerator.generateConcept(conceptInput);
  assertProductCountForFormat(concept.format, input.products.length);

  const marketingTitlesByProductId: Record<string, string> = {};
  if (concept.marketingTitles?.length) {
    input.products.forEach((product, index) => {
      const suggested = concept.marketingTitles?.[index];
      if (suggested) {
        marketingTitlesByProductId[product.id] = suggested;
      }
    });
  }

  const slides = buildTikTokSlides({
    format: concept.format,
    concept,
    products: input.products,
    marketingTitlesByProductId,
  });

  const contentId = randomUUID();
  const rendered = await renderAllSlides({
    slides,
    brand: input.brand,
    renderFn: input.renderFn,
  });

  for (const item of rendered) {
    const saved = await input.storage.saveSlidePng({
      contentId,
      slideId: item.slideId,
      png: item.png,
    });
    const slide = slides.find((s) => s.id === item.slideId);
    if (slide) {
      slide.imageUrl = saved.publicUrl;
    }
  }

  const now = new Date().toISOString();
  const content: TikTokContent = {
    id: contentId,
    status: "draft",
    format: concept.format,
    productIds: input.products.map((p) => p.id),
    products: input.products,
    concept,
    hook: concept.hook,
    description: concept.description,
    cta: concept.cta,
    slides,
    tone,
    exportedAt: null,
    postedAt: null,
    planId: input.planId ?? null,
    planItemId: input.planItemId ?? null,
    createdAt: now,
    updatedAt: now,
  };

  return input.contentRepo.create(content);
}

export async function regenerateTikTokContent(input: {
  content: TikTokContent;
  formatPreference: TikTokFormatId | "ai_choose";
  tone?: TikTokTone;
  conceptGenerator: AITikTokConceptGenerator;
  contentRepo: TikTokContentRepository;
  brand: TikTokBrandSettings;
  storage: TikTokAssetStorage;
  renderFn?: RenderSlideFn;
}): Promise<TikTokContent> {
  await input.storage.deleteContentAssets(input.content.id);

  const tone = input.tone ?? input.content.tone ?? DEFAULT_TIKTOK_TONE;
  const recentFormats = await input.contentRepo.listRecentFormats(8);
  const recentConcepts = await input.contentRepo.listRecentConcepts(8);
  const concept = await input.conceptGenerator.generateConcept({
    products: input.content.products,
    formatPreference: input.formatPreference,
    recentFormats,
    recentConcepts,
    tone,
  });

  const marketingTitlesByProductId: Record<string, string> = {};
  if (concept.marketingTitles?.length) {
    input.content.products.forEach((product, index) => {
      const suggested = concept.marketingTitles?.[index];
      if (suggested) {
        marketingTitlesByProductId[product.id] = suggested;
      }
    });
  }

  const slides = buildTikTokSlides({
    format: concept.format,
    concept,
    products: input.content.products,
    marketingTitlesByProductId,
  });

  const rendered = await renderAllSlides({
    slides,
    brand: input.brand,
    renderFn: input.renderFn,
  });

  for (const item of rendered) {
    const saved = await input.storage.saveSlidePng({
      contentId: input.content.id,
      slideId: item.slideId,
      png: item.png,
    });
    const slide = slides.find((s) => s.id === item.slideId);
    if (slide) {
      slide.imageUrl = saved.publicUrl;
    }
  }

  return input.contentRepo.update(input.content.id, {
    format: concept.format,
    concept,
    hook: concept.hook,
    description: concept.description,
    cta: concept.cta,
    slides,
    tone,
    status: "draft",
    exportedAt: null,
    postedAt: null,
  });
}

/**
 * Re-render PNGs from the current slide plan.
 * Preserves manually edited slide text by default.
 */
export async function reRenderTikTokContent(input: {
  content: TikTokContent;
  brand: TikTokBrandSettings;
  contentRepo: TikTokContentRepository;
  storage: TikTokAssetStorage;
  renderFn?: RenderSlideFn;
  /** When true, rebuild slides from format (discards manual slide edits). */
  rebuildSlides?: boolean;
}): Promise<TikTokContent> {
  const format = getTikTokFormat(input.content.format);
  if (!format) {
    throw new TikTokConceptError("unsupported_format", "Unknown format.");
  }

  let slides: TikTokSlide[];
  if (input.rebuildSlides || input.content.slides.length === 0) {
    const marketingTitlesByProductId: Record<string, string> = {};
    if (input.content.concept.marketingTitles?.length) {
      input.content.products.forEach((product, index) => {
        const suggested = input.content.concept.marketingTitles?.[index];
        if (suggested) {
          marketingTitlesByProductId[product.id] = suggested;
        }
      });
    }
    slides = buildTikTokSlides({
      format: input.content.format,
      concept: {
        hook: input.content.hook,
        description: input.content.description,
        cta: input.content.cta,
      },
      products: input.content.products,
      marketingTitlesByProductId,
    });
  } else {
    slides = applyConceptTextToSlides(input.content.slides, {
      hook: input.content.hook,
      description: input.content.description,
      cta: input.content.cta,
    });
  }

  await input.storage.deleteContentAssets(input.content.id);

  const rendered = await renderAllSlides({
    slides,
    brand: input.brand,
    renderFn: input.renderFn,
  });

  for (const item of rendered) {
    const saved = await input.storage.saveSlidePng({
      contentId: input.content.id,
      slideId: item.slideId,
      png: item.png,
    });
    const slide = slides.find((s) => s.id === item.slideId);
    if (slide) {
      slide.imageUrl = saved.publicUrl;
    }
  }

  return input.contentRepo.update(input.content.id, { slides });
}
