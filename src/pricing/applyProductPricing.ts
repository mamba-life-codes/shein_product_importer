import type { SheinProduct } from "../types/Product.js";
import { calculateLandedCost } from "./calculatePrice.js";
import { resolveCategoryId } from "./categories.js";

/**
 * Sets the business finalCategory (and legacy category mirror) then landed cost.
 * Does not touch AI suggestion fields.
 * `finalCategory` is stored as the stable category id.
 */
export function applyProductPricing(
  product: SheinProduct,
  finalCategory: string,
): SheinProduct {
  const categoryId = resolveCategoryId(finalCategory) ?? finalCategory;
  const landedCost = calculateLandedCost(product.salePrice, categoryId);
  return {
    ...product,
    finalCategory: categoryId,
    /** @deprecated Prefer finalCategory — kept in sync for compatibility. */
    category: categoryId,
    landedCost,
    /** @deprecated Prefer landedCost — mirrored for compatibility. */
    calculatedPrice: landedCost,
    sellingPrice: null,
  };
}
