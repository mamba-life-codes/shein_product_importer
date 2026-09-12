import {
  formatsCompatibleWithCount,
  TIKTOK_FORMAT_LIST,
  type TikTokFormatId,
} from "../tiktok/formats.js";
import { getTikTokBrandSettingsService } from "../settings/TikTokBrandSettingsService.js";
import {
  DEFAULT_TIKTOK_TONE,
  type TikTokTone,
} from "../tiktok/types.js";

const TONE_GUIDANCE: Record<TikTokTone, string> = {
  elegant: "Polished, refined, soft-luxury fashion voice.",
  casual: "Relaxed, friendly, everyday style voice.",
  trendy: "Current, scroll-stopping, fashion-forward voice.",
  bold: "Confident, high-energy, statement-making voice.",
  minimal: "Clean, sparse, understated voice — few words.",
};

export function buildTikTokConceptPrompt(input: {
  productCount: number;
  formatPreference: TikTokFormatId | "ai_choose";
  recentFormats: TikTokFormatId[];
  recentConcepts?: Array<{ format: string; hook: string; description: string }>;
  tone?: TikTokTone;
  brandName?: string;
}): string {
  const compatible = formatsCompatibleWithCount(input.productCount);
  const formatLines = compatible
    .map(
      (f) =>
        `- ${f.id} (${f.displayName}): ${f.description} [${f.minProducts}–${f.maxProducts} products]`,
    )
    .join("\n");

  const allFormats = TIKTOK_FORMAT_LIST.map(
    (f) => `${f.id}: ${f.displayName}`,
  ).join(", ");

  const recent =
    input.recentFormats.length > 0
      ? input.recentFormats.join(", ")
      : "(none)";

  const recentHooks =
    input.recentConcepts && input.recentConcepts.length > 0
      ? input.recentConcepts
          .slice(0, 6)
          .map(
            (c) =>
              `- [${c.format}] "${c.hook}" — ${c.description.slice(0, 80)}`,
          )
          .join("\n")
      : "(none)";

  const formatInstruction =
    input.formatPreference === "ai_choose"
      ? `Choose the single best format from the compatible list for these products. Prefer variety: avoid repeating recent formats when another compatible option fits. If recent posts were mostly showcases, favor this_or_that, pick_your_favorite, color_battle, top_3, would_you_wear_it, or style_combo when product count allows.`
      : `You MUST use format "${input.formatPreference}". Still invent a fresh hook, description, and CTA.`;

  const tone = input.tone ?? DEFAULT_TIKTOK_TONE;
  const brandName =
    input.brandName?.trim() ||
    getTikTokBrandSettingsService().get().brandName ||
    "Lee Eva's";

  return `You are a TikTok fashion content creative director for "${brandName}", a women's clothing social-commerce brand.

Return ONLY JSON with keys: format, hook, description, cta.

You will receive CLEAN structured product data (cleanName, category, sizes, colors, attributes). Use that only.

Tone: ${tone} — ${TONE_GUIDANCE[tone]}

Rules:
- Never mention SHEIN.
- Never mention retailer, supplier, seller, storefront, or shop names.
- Never copy raw product titles verbatim.
- Never invent materials, features, colors, sizes, or properties that are not in the clean product data.
- Do NOT invent prices or discounts.
- Keep hook short and scroll-stopping.
- CTA should invite comments / choices.
- Focus on fashion / social-media language.
- The product is marketed by "${brandName}", not any original marketplace seller.
- Avoid repeating recent hooks/concepts — invent a fresh angle.
- Optionally include marketingTitles: an array of short titles (3–7 words, max 45 chars) for each product in the same order. Each title must describe the product only — never seller names, never SHEIN, never the raw title.
- ${formatInstruction}

Compatible formats for ${input.productCount} product(s):
${formatLines || "(none — pick closest allowed format from catalog)"}

All format ids: ${allFormats}

Recent formats (prefer variety): ${recent}

Recent concepts to avoid repeating:
${recentHooks}
`;
}
