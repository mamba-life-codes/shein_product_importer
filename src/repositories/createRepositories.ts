import { createSupabaseAdmin, hasSupabaseEnv } from "../db/supabaseClient.js";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRICING_SETTINGS,
} from "../settings/defaults.js";
import {
  getCategorySettingsService,
  getPricingSettingsService,
  getSocialContentSettingsService,
} from "../settings/index.js";
import { InMemoryCategoryRepository } from "./InMemoryCategoryRepository.js";
import { InMemoryPricingSettingsRepository } from "./InMemoryPricingSettingsRepository.js";
import { InMemoryProductEventRepository } from "./InMemoryProductEventRepository.js";
import { InMemoryProductRepository } from "./InMemoryProductRepository.js";
import { InMemorySocialContentSettingsRepository } from "./InMemorySocialContentSettingsRepository.js";
import { SupabaseCategoryRepository } from "./SupabaseCategoryRepository.js";
import { SupabasePricingSettingsRepository } from "./SupabasePricingSettingsRepository.js";
import { SupabaseProductEventRepository } from "./SupabaseProductEventRepository.js";
import { SupabaseProductRepository } from "./SupabaseProductRepository.js";
import { SupabaseSocialContentSettingsRepository } from "./SupabaseSocialContentSettingsRepository.js";
import { InMemoryTikTokBrandSettingsRepository } from "./InMemoryTikTokBrandSettingsRepository.js";
import { InMemoryTikTokContentRepository } from "./InMemoryTikTokContentRepository.js";
import { SupabaseTikTokBrandSettingsRepository } from "./SupabaseTikTokBrandSettingsRepository.js";
import { SupabaseTikTokContentRepository } from "./SupabaseTikTokContentRepository.js";
import type {
  CategoryRepository,
  PricingSettingsRepository,
  ProductEventRepository,
  ProductEventType,
  ProductRepository,
  SocialContentSettingsRepository,
} from "./types.js";
import { InMemoryTikTokContentPlanRepository } from "./InMemoryTikTokContentPlanRepository.js";
import { SupabaseTikTokContentPlanRepository } from "./SupabaseTikTokContentPlanRepository.js";
import type {
  TikTokBrandSettingsRepository,
  TikTokContentRepository,
} from "./tiktokTypes.js";
import type { TikTokContentPlanRepository } from "./tiktokPlanTypes.js";
import {
  LocalTikTokAssetStorage,
  SupabaseTikTokAssetStorage,
  type TikTokAssetStorage,
} from "../tiktok/storage/TikTokAssetStorage.js";
import {
  LocalProductMediaStorage,
  SupabaseProductMediaStorage,
  type ProductMediaStorage,
} from "../media/ProductMediaStorage.js";
import { InMemoryProductMediaAssetRepository } from "./InMemoryProductMediaAssetRepository.js";
import { SupabaseProductMediaAssetRepository } from "./SupabaseProductMediaAssetRepository.js";
import type { ProductMediaAssetRepository } from "./productMediaTypes.js";
import {
  getTikTokBrandSettingsService,
} from "../settings/TikTokBrandSettingsService.js";

export type AppRepositories = {
  products: ProductRepository;
  categories: CategoryRepository;
  pricing: PricingSettingsRepository;
  social: SocialContentSettingsRepository;
  events: ProductEventRepository;
  tiktokContent: TikTokContentRepository;
  tiktokPlans: TikTokContentPlanRepository;
  tiktokBrand: TikTokBrandSettingsRepository;
  tiktokStorage: TikTokAssetStorage;
  productMedia: ProductMediaAssetRepository;
  productMediaStorage: ProductMediaStorage;
  /** True when backed by Supabase (survives process restart). */
  persistenceMode: "supabase" | "memory";
};

let sharedRepos: AppRepositories | null = null;

export function createRepositories(
  mode: "auto" | "memory" | "supabase" = "auto",
): AppRepositories {
  const useSupabase =
    mode === "supabase" || (mode === "auto" && hasSupabaseEnv());

  if (useSupabase) {
    const client = createSupabaseAdmin();
    return {
      products: new SupabaseProductRepository(client),
      categories: new SupabaseCategoryRepository(client),
      pricing: new SupabasePricingSettingsRepository(client),
      social: new SupabaseSocialContentSettingsRepository(client),
      events: new SupabaseProductEventRepository(client),
      tiktokContent: new SupabaseTikTokContentRepository(client),
      tiktokPlans: new SupabaseTikTokContentPlanRepository(client),
      tiktokBrand: new SupabaseTikTokBrandSettingsRepository(client),
      tiktokStorage: new SupabaseTikTokAssetStorage(client),
      productMedia: new SupabaseProductMediaAssetRepository(client),
      productMediaStorage: new SupabaseProductMediaStorage(client),
      persistenceMode: "supabase",
    };
  }

  return {
    products: new InMemoryProductRepository(),
    categories: new InMemoryCategoryRepository(),
    pricing: new InMemoryPricingSettingsRepository(),
    social: new InMemorySocialContentSettingsRepository(),
    events: new InMemoryProductEventRepository(),
    tiktokContent: new InMemoryTikTokContentRepository(),
    tiktokPlans: new InMemoryTikTokContentPlanRepository(),
    tiktokBrand: new InMemoryTikTokBrandSettingsRepository(),
    tiktokStorage: new LocalTikTokAssetStorage(),
    productMedia: new InMemoryProductMediaAssetRepository(),
    productMediaStorage: new LocalProductMediaStorage(),
    persistenceMode: "memory",
  };
}

export function getRepositories(): AppRepositories {
  if (!sharedRepos) {
    sharedRepos = createRepositories("auto");
  }
  return sharedRepos;
}

/** Test helper */
export function setRepositoriesForTest(repos: AppRepositories | null): void {
  sharedRepos = repos;
}

/**
 * Idempotent settings bootstrap:
 * - If categories empty → seed defaults (do not overwrite existing)
 * - Ensure pricing + social settings rows exist
 * - Load into in-process settings services used by pricing/AI/social
 */
export async function bootstrapPersistence(
  repos: AppRepositories = getRepositories(),
): Promise<void> {
  const existingCategories = await repos.categories.list();
  if (existingCategories.length === 0) {
    await repos.categories.replaceAll(DEFAULT_CATEGORIES);
  }

  const pricing = await repos.pricing.get();
  await repos.pricing.save(
    pricing.shipmentMultiplier > 0 ? pricing : DEFAULT_PRICING_SETTINGS,
  );

  const social = await repos.social.get();
  await repos.social.save(social);

  const tiktokBrand = await repos.tiktokBrand.get();
  await repos.tiktokBrand.save(tiktokBrand);

  const categories = await repos.categories.list();
  const resolvedPricing = await repos.pricing.get();
  const resolvedSocial = await repos.social.get();
  const resolvedTikTokBrand = await repos.tiktokBrand.get();

  getCategorySettingsService().replaceAll(categories);
  getPricingSettingsService().replace(resolvedPricing);
  getSocialContentSettingsService().replace(resolvedSocial);
  getTikTokBrandSettingsService().replace(resolvedTikTokBrand);
}

export async function recordEventSafe(
  repos: AppRepositories,
  productId: string,
  eventType: ProductEventType,
  metadata?: Record<string, unknown>,
): Promise<void> {
  try {
    await repos.events.record(productId, eventType, metadata);
  } catch (error) {
    console.error("product_event persistence failed:", error);
  }
}
