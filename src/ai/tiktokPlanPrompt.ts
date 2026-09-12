import {
  TIKTOK_FORMAT_LIST,
  type TikTokFormatId,
} from "../tiktok/formats.js";
import { getTikTokBrandSettingsService } from "../settings/TikTokBrandSettingsService.js";
import {
  PLAN_DEFAULT_POSTS,
  PLAN_MAX_POSTS,
  PLAN_MIN_POSTS,
} from "../tiktok/planTypes.js";

export function buildTikTokPlanPrompt(input: {
  productCount: number;
  requestedPostCount: number;
  recentFormats: TikTokFormatId[];
  recentConcepts?: Array<{ format: string; hook: string; description: string }>;
  recentProductUsage?: Array<{
    productId: string;
    previousFormat: string;
    previousCreatedAt: string;
  }>;
  brandName?: string;
}): string {
  const count = Math.min(
    PLAN_MAX_POSTS,
    Math.max(PLAN_MIN_POSTS, input.requestedPostCount || PLAN_DEFAULT_POSTS),
  );

  const formatLines = TIKTOK_FORMAT_LIST.map(
    (f) =>
      `- ${f.id} (${f.displayName}): ${f.description} [${f.minProducts}–${f.maxProducts} products]`,
  ).join("\n");

  const recent =
    input.recentFormats.length > 0
      ? input.recentFormats.join(", ")
      : "(none)";

  const recentHooks =
    input.recentConcepts && input.recentConcepts.length > 0
      ? input.recentConcepts
          .slice(0, 6)
          .map((c) => `- [${c.format}] "${c.hook}"`)
          .join("\n")
      : "(none)";

  const usage =
    input.recentProductUsage && input.recentProductUsage.length > 0
      ? input.recentProductUsage
          .slice(0, 12)
          .map(
            (u) =>
              `- product ${u.productId} recently in ${u.previousFormat} (${u.previousCreatedAt})`,
          )
          .join("\n")
      : "(none)";

  const brandName =
    input.brandName?.trim() ||
    getTikTokBrandSettingsService().get().brandName ||
    "Lee Eva's";

  return `You are a TikTok content planner for "${brandName}", a women's clothing social-commerce brand.

Return ONLY JSON: { "posts": [ { "format", "productIds", "hook", "reason" } ] }

Propose exactly ${count} distinct TikTok post concepts from the CLEAN product list.

Rules:
- Use only product ids from the provided clean products.
- format MUST be one of the format ids listed below.
- productIds count MUST satisfy that format's product bounds (example: top_3 needs exactly 3 products; this_or_that needs exactly 2; would_you_wear_it needs exactly 1).
- Prefer variety across formats when product counts allow.
- Avoid repeating recent formats/hooks when another option fits.
- A product MAY appear in more than one post, but distribute naturally — do not put every product in every post.
- Never mention SHEIN, retailers, suppliers, sellers, storefronts, or shop names.
- Never invent prices, discounts, or materials not in the clean data.
- Never include prices in hooks or reasons.
- Hooks must be short and scroll-stopping.
- reason explains why the combo/format works (for the planner UI).

Available formats:
${formatLines}

Selected product count: ${input.productCount}
Requested posts: ${count}

Recent formats (prefer variety): ${recent}

Recent hooks to avoid repeating:
${recentHooks}

Recent product usage (informational, still allowed):
${usage}
`;
}
