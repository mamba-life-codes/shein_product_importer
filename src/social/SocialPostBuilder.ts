import {
  formatCategoryEmojiLine,
  type CategoryEmojiConfig,
  DEFAULT_CATEGORY_EMOJIS,
} from "./categoryEmojis.js";
import type { SocialContentSettings } from "../settings/defaults.js";

export type SocialPostProductFacts = {
  name: string;
  /** Category id or display name */
  category?: string | null;
  sizes?: string[];
  colors?: string[];
};

export type SocialPostBuildInput = {
  product: SocialPostProductFacts;
  /** AI marketing description only — never contact/prices */
  description: string;
  settings: SocialContentSettings;
  categoryEmojis?: CategoryEmojiConfig;
};

/**
 * Deterministic Telegram caption builder.
 * AI supplies marketing description; app controls structure, emoji, sizes/colors, contacts.
 */
export function buildTelegramCaption(input: SocialPostBuildInput): string {
  const { product, settings } = input;
  const description = sanitizeDescription(input.description);
  const lines: string[] = [];

  lines.push(
    formatCategoryEmojiLine(product.category, input.categoryEmojis ?? DEFAULT_CATEGORY_EMOJIS),
  );
  lines.push("");

  if (description) {
    lines.push(description);
    lines.push("");
  }

  if (settings.availableOnHandText.trim()) {
    lines.push(settings.availableOnHandText.trim());
    lines.push("");
  }

  if (settings.saleText.trim()) {
    lines.push(settings.saleText.trim());
  }
  if (settings.qualityText.trim()) {
    lines.push(settings.qualityText.trim());
  }
  if (settings.saleText.trim() || settings.qualityText.trim()) {
    lines.push("");
  }

  const sizes = normalizeList(product.sizes);
  const colors = normalizeList(product.colors);
  if (sizes.length > 0) {
    lines.push(`📏 Sizes: ${sizes.join(", ")}`);
  }
  if (colors.length > 0) {
    lines.push(`🎨 Colors: ${colors.join(", ")}`);
  }
  if (sizes.length > 0 || colors.length > 0) {
    lines.push("");
  }

  const telegram = settings.telegramUsername.trim();
  if (telegram) {
    const handle = telegram.startsWith("@") ? telegram : `@${telegram}`;
    lines.push(`📩 Order: ${handle}`);
  }

  const phones = [settings.phone1, settings.phone2]
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (phones.length === 1) {
    lines.push(`📞 ${phones[0]}`);
  } else if (phones.length >= 2) {
    lines.push(`📞 ${phones[0]} or ${phones[1]}`);
  }

  if (telegram || phones.length > 0) {
    lines.push("");
  }

  if (settings.closingText.trim()) {
    lines.push(settings.closingText.trim());
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Assemble API-compatible { title, body, caption } from AI description + builder.
 */
export function assembleSocialContentResult(input: SocialPostBuildInput): {
  title: string;
  body: string;
  caption: string;
} {
  const description = sanitizeDescription(input.description);
  const caption = buildTelegramCaption({ ...input, description });
  return {
    title: input.product.name.trim() || "Product",
    body: description,
    caption,
  };
}

function sanitizeDescription(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

function normalizeList(values: string[] | undefined): string[] {
  if (!Array.isArray(values)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/** Detect forbidden price-like content in a caption (tests / guards). */
export function captionContainsForbiddenPricing(caption: string): boolean {
  return /landed\s*cost|sale\s*price|source\s*price|selling\s*price|\bETB\b|\bUSD\b|\$\d|\d+\s*ETB/i.test(
    caption,
  );
}
