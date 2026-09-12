import type { CategoryConfig } from "../settings/defaults.js";

/**
 * Build a classification prompt from the current enabled category list.
 * Categories are never hard-coded here — Settings drives the list.
 */
export function buildClassificationPrompt(
  enabledCategories: CategoryConfig[],
): string {
  const names = enabledCategories.map((c) => c.name);
  const list = names.join("\n");
  const othersHint = names.includes("Others")
    ? `\nOthers:\nAnything that does not clearly belong to the other categories above.\n`
    : "";

  return `You are classifying products for a women's fashion/social-commerce store.

Choose exactly ONE category from this list (return the category name exactly as written):

${list}

Use the product name, attributes, sizes, colors and product image.
${othersHint}
Do not classify based only on one ambiguous keyword.
Use the image when available.
If uncertain, choose the most appropriate category but lower the confidence.

Return JSON only matching the schema. category MUST be exactly one of the allowed names above. confidence MUST be between 0 and 1.`;
}

/**
 * @deprecated Prefer buildClassificationPrompt(enabledCategories).
 * Kept for older imports; uses a static snapshot of default names.
 */
export const CLASSIFICATION_PROMPT = buildClassificationPrompt([
  { id: "dress", name: "Dress", enabled: true, fee: 900 },
  { id: "crop", name: "Crop", enabled: true, fee: 700 },
  { id: "bag", name: "Bag", enabled: true, fee: 700 },
  { id: "others", name: "Others", enabled: true, fee: 400 },
]);
