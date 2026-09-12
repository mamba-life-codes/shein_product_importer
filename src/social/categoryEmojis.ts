/**
 * Centralized category → emoji mapping for Telegram posts.
 * Keys are category ids (stable). Lookup also accepts display names.
 */

export type CategoryEmojiConfig = Record<string, string[]>;

export const DEFAULT_CATEGORY_EMOJIS: CategoryEmojiConfig = {
  crop: ["👚", "💥"],
  jeans: ["👖", "💥"],
  jacket: ["🧥", "🔥"],
  dress: ["👗", "💥"],
  miniskirt: ["👗", "🔥"],
  shoe: ["👠", "✨"],
  bag: ["👜", "💥"],
  scarf: ["🧣", "✨"],
  coat: ["🧥", "🔥"],
  cardigan: ["🧶", "✨"],
  others: ["✨"],
};

const NAME_TO_ID: Record<string, string> = {
  crop: "crop",
  jeans: "jeans",
  jacket: "jacket",
  dress: "dress",
  miniskirt: "miniskirt",
  shoe: "shoe",
  bag: "bag",
  scarf: "scarf",
  coat: "coat",
  cardigan: "cardigan",
  others: "others",
};

export function resolveCategoryIdForEmoji(
  categoryIdOrName: string | null | undefined,
): string | null {
  if (!categoryIdOrName || !categoryIdOrName.trim()) {
    return null;
  }
  const key = categoryIdOrName.trim().toLowerCase();
  if (DEFAULT_CATEGORY_EMOJIS[key]) {
    return key;
  }
  return NAME_TO_ID[key] ?? null;
}

export function getCategoryEmojis(
  categoryIdOrName: string | null | undefined,
  config: CategoryEmojiConfig = DEFAULT_CATEGORY_EMOJIS,
): string[] {
  const id = resolveCategoryIdForEmoji(categoryIdOrName);
  if (!id) {
    return config.others ?? ["✨"];
  }
  return config[id] ?? config.others ?? ["✨"];
}

export function formatCategoryEmojiLine(
  categoryIdOrName: string | null | undefined,
  config: CategoryEmojiConfig = DEFAULT_CATEGORY_EMOJIS,
): string {
  const emojis = getCategoryEmojis(categoryIdOrName, config).join("");
  return `Type: ${emojis}`;
}
