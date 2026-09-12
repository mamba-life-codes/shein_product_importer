import { formatConfidencePercent } from "../lib/formatConfidence";
import { formatEtbPrice } from "../lib/formatPrice";
import {
  canPublishInstagram,
  canPublishProduct,
  getMarketingDescription,
  instagramStatusLabel,
  isInstagramPublished,
  isProductPublished,
  telegramStatusLabel,
  type PlatformConnectionStatus,
  type TikTokProductPublishState,
} from "../lib/dashboardProducts";
import type {
  CategoryConfig,
  ProductCategory,
  ReviewProduct,
} from "../types/product";

type DashboardProductCardProps = {
  product: ReviewProduct;
  categories: CategoryConfig[];
  selected: boolean;
  platformStatus: PlatformConnectionStatus | null;
  tiktokState: TikTokProductPublishState;
  onToggleSelected: (productId: string, selected: boolean) => void;
  onFinalCategoryChange: (
    productId: string,
    finalCategory: ProductCategory | null,
  ) => void;
  onSocialCaptionChange: (productId: string, caption: string) => void;
  onSocialTitleChange: (productId: string, title: string) => void;
  onToggleContentEdit: (productId: string, editing: boolean) => void;
  onGenerateContent: (productId: string) => void;
  onPublishTelegram: (productId: string) => void;
  onPublishInstagram: (productId: string) => void;
  onOpenTikTokStudio: (productId: string) => void;
};

function categoryLabel(
  categories: CategoryConfig[],
  id: string | null | undefined,
): string {
  if (!id) {
    return "—";
  }
  return categories.find((c) => c.id === id)?.name ?? id;
}

export function DashboardProductCard({
  product,
  categories,
  selected,
  platformStatus,
  tiktokState,
  onToggleSelected,
  onFinalCategoryChange,
  onSocialCaptionChange,
  onSocialTitleChange,
  onToggleContentEdit,
  onGenerateContent,
  onPublishTelegram,
  onPublishInstagram,
  onOpenTikTokStudio,
}: DashboardProductCardProps) {
  const enabledCategories = categories.filter((c) => c.enabled);
  const imageUrls =
    product.images.length > 0
      ? product.images
      : product.primaryImage
        ? [product.primaryImage]
        : [];
  const published = isProductPublished(product);
  const instagramPublished = isInstagramPublished(product);
  const landed = product.landedCost ?? product.calculatedPrice;
  const generating = Boolean(product.generatingContent);
  const posting = product.postingStatus === "posting";
  const instagramPosting = product.instagramPostingStatus === "posting";
  const instagramFailed = product.instagramPostingStatus === "failed";
  const instagramConnected = Boolean(platformStatus?.instagram.configured);
  const marketingDescription = getMarketingDescription(product);

  return (
    <article
      data-testid={`dashboard-card-${product.id}`}
      className="grid gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm lg:grid-cols-[auto_160px_1fr_1.2fr]"
    >
      <div className="flex items-start pt-1">
        <input
          type="checkbox"
          aria-label={`Select ${product.name}`}
          checked={selected}
          disabled={published}
          onChange={(event) =>
            onToggleSelected(product.id, event.target.checked)
          }
          className="size-4"
        />
      </div>

      <div className="overflow-hidden rounded-xl bg-stone-100">
        {imageUrls.length > 0 ? (
          <img
            src={imageUrls[0]}
            alt=""
            className="aspect-square w-full object-contain"
          />
        ) : (
          <div className="flex aspect-square items-center justify-center text-sm text-stone-400">
            No image
          </div>
        )}
      </div>

      <div className="space-y-2 text-sm">
        <h3 className="text-base font-semibold text-stone-900">
          {product.name}
        </h3>
        {product.sku ? (
          <p className="text-stone-500">
            SKU <span className="font-medium text-stone-700">{product.sku}</span>
          </p>
        ) : null}

        <p className="text-stone-700">
          <span className="font-medium text-stone-500">AI</span>{" "}
          {categoryLabel(categories, product.aiCategory)}
          {product.aiConfidence != null ? (
            <span className="text-stone-500">
              {" "}
              ({formatConfidencePercent(product.aiConfidence)})
            </span>
          ) : null}
        </p>

        <label className="flex flex-col gap-1">
          <span className="font-medium text-stone-500">Final category</span>
          <select
            aria-label={`Final category for ${product.name}`}
            value={product.finalCategory ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              onFinalCategoryChange(product.id, value === "" ? null : value);
            }}
            className="min-h-10 rounded-lg border border-stone-300 bg-white px-3"
          >
            <option value="">Select category</option>
            {enabledCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>

        {product.sizes.length > 0 ? (
          <p>
            <span className="font-medium text-stone-500">Sizes</span>{" "}
            {product.sizes.join(", ")}
          </p>
        ) : null}
        {product.colors.length > 0 ? (
          <p>
            <span className="font-medium text-stone-500">Colors</span>{" "}
            {product.colors.join(", ")}
          </p>
        ) : null}

        <div className="border-t border-stone-100 pt-2">
          <p className="text-xs font-medium tracking-wide text-stone-500 uppercase">
            Landed Cost
          </p>
          <p className="text-lg font-semibold text-stone-900">
            {formatEtbPrice(landed)}
          </p>
        </div>

        <div
          className="space-y-2 border-t border-stone-100 pt-2"
          data-testid={`social-publishing-${product.id}`}
        >
          <p className="text-xs font-medium tracking-wide text-stone-500 uppercase">
            Social Publishing
          </p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-stone-500">
                <th className="py-1 font-medium">Platform</th>
                <th className="py-1 font-medium">Status</th>
                <th className="py-1 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-stone-100">
                <td className="py-2 font-medium text-stone-800">Telegram</td>
                <td className="py-2 text-stone-700">
                  {telegramStatusLabel(product)}
                </td>
                <td className="py-2">
                  {published ? (
                    <span className="text-xs font-semibold text-emerald-700">
                      Published ✓
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canPublishProduct(product)}
                      onClick={() => onPublishTelegram(product.id)}
                      className="rounded-lg bg-sky-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {posting
                        ? "Posting..."
                        : product.postingStatus === "failed"
                          ? "Retry Telegram"
                          : "Post Telegram"}
                    </button>
                  )}
                </td>
              </tr>
              <tr className="border-t border-stone-100">
                <td className="py-2 font-medium text-stone-800">Instagram</td>
                <td className="py-2 text-stone-700">
                  {instagramStatusLabel(product, instagramConnected)}
                </td>
                <td className="py-2">
                  {!instagramConnected ? (
                    <span className="text-xs text-stone-500">—</span>
                  ) : instagramPublished ? (
                    <span className="text-xs font-semibold text-emerald-700">
                      Published ✓
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canPublishInstagram(product)}
                      onClick={() => onPublishInstagram(product.id)}
                      className="rounded-lg bg-pink-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {instagramPosting
                        ? "Posting..."
                        : instagramFailed
                          ? "Retry Instagram"
                          : "Post Instagram"}
                    </button>
                  )}
                </td>
              </tr>
              <tr className="border-t border-stone-100">
                <td className="py-2 font-medium text-stone-800">TikTok</td>
                <td className="py-2 text-stone-700">{tiktokState.label}</td>
                <td className="py-2">
                  <button
                    type="button"
                    onClick={() => onOpenTikTokStudio(product.id)}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800"
                  >
                    {tiktokState.status === "none"
                      ? "Create Content"
                      : "Open TikTok Studio"}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-3 text-sm">
        <div>
          <p className="font-medium text-stone-500">Shared social caption</p>
          <p className="text-xs text-stone-500">
            Same edited caption is used for Telegram and Instagram. Editing does
            not call AI.
          </p>
        </div>

        {marketingDescription ? (
          <p className="text-xs text-stone-600" data-testid="marketing-description">
            <span className="font-medium text-stone-500">Marketing text: </span>
            {marketingDescription.slice(0, 120)}
            {marketingDescription.length > 120 ? "…" : ""}
          </p>
        ) : null}

        {generating ? (
          <p role="status" className="text-stone-600">
            Generating post...
          </p>
        ) : null}

        {product.socialContent ? (
          product.editingContent ? (
            <div className="space-y-2">
              <input
                aria-label={`Edit title for ${product.name}`}
                value={product.socialContent.title}
                onChange={(event) =>
                  onSocialTitleChange(product.id, event.target.value)
                }
                className="min-h-10 w-full rounded-lg border border-stone-300 px-3"
              />
              <textarea
                aria-label={`Edit caption for ${product.name}`}
                value={product.socialContent.caption}
                onChange={(event) =>
                  onSocialCaptionChange(product.id, event.target.value)
                }
                rows={8}
                className="w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>
          ) : (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-xl border border-stone-200 bg-stone-50 p-3 font-sans text-sm leading-relaxed text-stone-800">
              {product.socialContent.caption}
            </pre>
          )
        ) : (
          <p className="text-stone-600">No content yet</p>
        )}

        {product.contentError ? (
          <p className="font-medium text-red-600" role="alert">
            {product.contentError}
          </p>
        ) : null}
        {product.publishError ? (
          <p className="font-medium text-red-600" role="alert">
            {product.publishError}
          </p>
        ) : null}
        {product.instagramPublishError || product.instagramError ? (
          <p className="font-medium text-red-600" role="alert">
            {product.instagramPublishError || product.instagramError}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {product.socialContent ? (
            <button
              type="button"
              onClick={() =>
                onToggleContentEdit(product.id, !product.editingContent)
              }
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700"
            >
              {product.editingContent ? "Done" : "Edit caption"}
            </button>
          ) : null}
          <button
            type="button"
            disabled={generating}
            onClick={() => onGenerateContent(product.id)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 disabled:opacity-50"
          >
            Regenerate
          </button>
        </div>
      </div>
    </article>
  );
}
