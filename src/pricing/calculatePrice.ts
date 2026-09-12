import {
  getCategorySettingsService,
  resolveCategoryId,
} from "./categories.js";
import {
  getPricingSettingsService,
  type CategoryConfig,
  type PricingSettings,
} from "../settings/index.js";

/**
 * Ethiopian landed cost (internal business cost, NOT selling price):
 *   landedCost = (sourcePrice × shipmentMultiplier) + categoryFee
 *
 * Default shipmentMultiplier is 130.
 *
 * Money precision:
 * - Source prices are converted to integer cents via Math.round(price * 100)
 *   before multiplying, then converted back by dividing by 100.
 * - Category fees are whole ETB amounts and are added after.
 *
 * Invalid inputs return null — never a guessed cost.
 */
export function calculateLandedCost(
  sourcePrice: unknown,
  categoryIdOrName: unknown,
  pricing: PricingSettings = getPricingSettingsService().get(),
  categories: CategoryConfig[] = getCategorySettingsService().getAll(),
): number | null {
  if (typeof categoryIdOrName !== "string" || !categoryIdOrName.trim()) {
    return null;
  }

  const category =
    categories.find((c) => c.id === categoryIdOrName) ??
    categories.find(
      (c) => c.name.toLowerCase() === categoryIdOrName.trim().toLowerCase(),
    );
  if (!category) {
    return null;
  }

  const amount = coerceNonNegativeFiniteNumber(sourcePrice);
  if (amount === null) {
    return null;
  }

  const multiplier = pricing.shipmentMultiplier;
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    return null;
  }

  const sourceCents = Math.round(amount * 100);
  const scaled = (sourceCents * multiplier) / 100;
  return scaled + category.fee;
}

/**
 * @deprecated Prefer calculateLandedCost. Same default formula using live settings.
 */
export function calculatePrice(
  sourcePrice: unknown,
  category: unknown,
): number | null {
  const id = resolveCategoryId(category);
  if (!id) {
    return null;
  }
  return calculateLandedCost(sourcePrice, id);
}

function coerceNonNegativeFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  let numeric: number;
  if (typeof value === "number") {
    numeric = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    numeric = Number(trimmed);
  } else {
    return null;
  }

  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }

  return numeric;
}

export type { ProductCategory } from "./categories.js";
