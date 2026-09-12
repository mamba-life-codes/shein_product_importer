/**
 * Category helpers — backed by configurable settings (V0.6).
 * Prefer CategorySettingsService for runtime configuration.
 */
export type {
  CategoryConfig,
  ProductCategory,
} from "../settings/defaults.js";
export {
  DEFAULT_CATEGORIES,
  PRODUCT_CATEGORIES,
} from "../settings/defaults.js";
export { getCategorySettingsService } from "../settings/CategorySettingsService.js";

import { getCategorySettingsService } from "../settings/CategorySettingsService.js";
import { DEFAULT_CATEGORIES } from "../settings/defaults.js";

/**
 * Default fee map (name → fee) for documentation / legacy tests.
 * Runtime pricing uses CategorySettingsService fees by id.
 */
export const CATEGORY_FEES: Record<string, number> = Object.fromEntries(
  DEFAULT_CATEGORIES.map((c) => [c.name, c.fee]),
);

/** True if value matches a known category id or display name in current settings. */
export function isProductCategory(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) {
    return false;
  }
  return Boolean(getCategorySettingsService().findByIdOrName(value));
}

/** Resolve category id from id or display name; null if unknown. */
export function resolveCategoryId(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }
  return getCategorySettingsService().findByIdOrName(value)?.id ?? null;
}
