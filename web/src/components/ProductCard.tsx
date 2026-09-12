import { useState } from "react";
import { formatConfidencePercent } from "../lib/formatConfidence";
import { formatEtbPrice, formatSheinPrice } from "../lib/formatPrice";
import type { CategoryConfig, ProductCategory, ReviewProduct } from "../types/product";

type ProductCardProps = {
  product: ReviewProduct;
  categories: CategoryConfig[];
  onFinalCategoryChange: (
    productId: string,
    finalCategory: ProductCategory | null,
  ) => void;
  onToggleOverride: (productId: string, show: boolean) => void;
  onClassify: (productId: string) => void;
  onGenerateContent: (productId: string) => void;
  onStartManualContent: (productId: string) => void;
  onPublishTelegram: (productId: string) => void;
  onSocialCaptionChange: (productId: string, caption: string) => void;
  onToggleContentEdit: (productId: string, editing: boolean) => void;
  onApprove: (productId: string) => void;
  onReject: (productId: string) => void;
  onUndo: (productId: string) => void;
};

function categoryLabel(
  categories: CategoryConfig[],
  id: string | null | undefined,
): string {
  if (!id) {
    return "";
  }
  return categories.find((c) => c.id === id)?.name ?? id;
}

export function ProductCard({
  product,
  categories,
  onFinalCategoryChange,
  onToggleOverride,
  onClassify,
  onGenerateContent,
  onStartManualContent,
  onPublishTelegram,
  onSocialCaptionChange,
  onToggleContentEdit,
  onApprove,
  onReject,
  onUndo,
}: ProductCardProps) {
  const [approveError, setApproveError] = useState<string | null>(null);

  const imageUrls =
    product.images.length > 0
      ? product.images
      : product.primaryImage
        ? [product.primaryImage]
        : [];

  const showOriginal =
    product.originalPrice !== null &&
    product.salePrice !== null &&
    product.originalPrice !== product.salePrice;

  const status = product.approvalStatus;
  const borderClass =
    status === "approved"
      ? "border-emerald-300 ring-1 ring-emerald-200"
      : status === "rejected"
        ? "border-stone-300 opacity-80"
        : "border-stone-200";

  const enabledCategories = categories.filter((c) => c.enabled);
  const landed = product.landedCost ?? product.calculatedPrice;
  const classifying =
    product.classifying || product.classificationStatus === "loading";
  const generating =
    product.generatingContent || product.contentStatus === "loading";

  function handleApprove() {
    if (!product.finalCategory) {
      setApproveError(
        "Please select a category before approving this product.",
      );
      return;
    }
    setApproveError(null);
    onApprove(product.id);
  }

  return (
    <article
      data-testid={`product-card-${product.id}`}
      data-status={status}
      className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-sm ${borderClass}`}
    >
      <div className="bg-stone-100">
        {imageUrls.length > 0 ? (
          <div
            className={`grid gap-1 ${imageUrls.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
          >
            {imageUrls.map((src) => (
              <img
                key={src}
                src={src}
                alt=""
                className="aspect-square w-full object-cover"
              />
            ))}
          </div>
        ) : (
          <div className="flex aspect-square items-center justify-center text-sm text-stone-400">
            No image
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {status === "approved" ? (
          <p className="text-sm font-medium text-emerald-700">✓ Approved</p>
        ) : null}
        {status === "rejected" ? (
          <p className="text-sm font-medium text-stone-500">Rejected</p>
        ) : null}

        <h2 className="text-base leading-snug font-semibold text-stone-900">
          {product.name}
        </h2>

        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-xs font-medium tracking-wide text-stone-500 uppercase">
            SHEIN sale price
          </span>
          {showOriginal ? (
            <span className="text-sm text-stone-400 line-through">
              {formatSheinPrice(product.originalPrice)}
            </span>
          ) : null}
          <span className="text-lg font-semibold text-stone-900">
            {formatSheinPrice(product.salePrice)}
          </span>
        </div>

        {product.sizes.length > 0 ? (
          <p className="text-sm text-stone-700">
            <span className="font-medium text-stone-500">Size</span>{" "}
            {product.sizes.join(", ")}
          </p>
        ) : null}

        {product.colors.length > 0 ? (
          <p className="text-sm text-stone-700">
            <span className="font-medium text-stone-500">Color</span>{" "}
            {product.colors.join(", ")}
          </p>
        ) : null}

        <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm">
          <p className="font-medium text-stone-500">AI Category</p>
          {classifying ? (
            <p className="mt-1 text-stone-600" role="status">
              Classifying...
            </p>
          ) : product.aiCategory ? (
            <div className="mt-1 space-y-1">
              <p className="text-stone-900">
                Classified:{" "}
                <span className="font-semibold">
                  {categoryLabel(categories, product.aiCategory)}
                </span>{" "}
                <span className="text-stone-500">
                  {formatConfidencePercent(product.aiConfidence)}
                </span>
              </p>
              {product.aiReason ? (
                <p className="text-stone-600">
                  <span className="font-medium text-stone-500">Reason:</span>{" "}
                  {product.aiReason}
                </p>
              ) : null}
              {status === "pending" ? (
                <button
                  type="button"
                  onClick={() => onToggleOverride(product.id, true)}
                  className="mt-2 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700"
                >
                  Change Category
                </button>
              ) : null}
            </div>
          ) : product.classificationStatus !== "failed" ? (
            <p className="mt-1 text-stone-600">Waiting for classification...</p>
          ) : null}

          {product.classificationStatus === "failed" || product.classifyError ? (
            <div className="mt-2 space-y-2">
              <p className="font-medium text-red-600" role="alert">
                Classification failed
              </p>
              {product.classifyError &&
              product.classifyError !== "Classification failed" ? (
                <p className="text-xs text-red-600/90">{product.classifyError}</p>
              ) : null}
              <button
                type="button"
                disabled={Boolean(classifying)}
                onClick={() => onClassify(product.id)}
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          ) : null}
        </div>

        {(product.showCategoryOverride ||
          (product.finalCategory && status === "pending") ||
          (!product.aiCategory && status === "pending")) && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-stone-500">Final category</span>
            <select
              aria-label={`Final category for ${product.name}`}
              value={product.finalCategory ?? ""}
              disabled={status !== "pending"}
              onChange={(event) => {
                setApproveError(null);
                const value = event.target.value;
                onFinalCategoryChange(
                  product.id,
                  value === "" ? null : value,
                );
              }}
              className="min-h-10 rounded-lg border border-stone-300 bg-white px-3 outline-none ring-stone-400 focus:ring-2 disabled:opacity-60"
            >
              <option value="">Select category</option>
              {enabledCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {product.finalCategory ? (
          <p className="text-sm text-stone-700">
            <span className="font-medium text-stone-500">Final</span>{" "}
            {categoryLabel(categories, product.finalCategory)}
          </p>
        ) : null}

        <div className="border-t border-stone-100 pt-3">
          <p className="text-xs font-medium tracking-wide text-stone-500 uppercase">
            Landed Cost
          </p>
          <p className="text-xl font-semibold text-stone-900">
            {product.finalCategory ? formatEtbPrice(landed) : "—"}
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-stone-50/80 p-3 text-sm">
          <p className="font-medium text-stone-500">Social post</p>
          {generating ? (
            <p className="mt-1 text-stone-600" role="status">
              Generating post...
            </p>
          ) : null}

          {product.socialContent && !generating ? (
            <div className="mt-2 space-y-2">
              <p className="text-xs font-semibold text-emerald-700">Post ready</p>
              {product.editingContent ? (
                <textarea
                  aria-label={`Edit caption for ${product.name}`}
                  value={product.socialContent.caption}
                  onChange={(event) =>
                    onSocialCaptionChange(product.id, event.target.value)
                  }
                  rows={8}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none ring-stone-400 focus:ring-2"
                />
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-stone-800">
                  {product.socialContent.caption}
                </pre>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onToggleContentEdit(product.id, !product.editingContent)
                  }
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700"
                >
                  {product.editingContent ? "Done" : "Edit"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(generating)}
                  onClick={() => onGenerateContent(product.id)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 disabled:opacity-50"
                >
                  Regenerate
                </button>
                {status === "approved" ? (
                  product.postingStatus === "posted" ? (
                    <p className="self-center text-xs font-semibold text-emerald-700">
                      ✓ Posted to Telegram
                    </p>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        product.postingStatus === "posting" ||
                        Boolean(generating) ||
                        !product.socialContent.caption.trim()
                      }
                      onClick={() => onPublishTelegram(product.id)}
                      className="rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {product.postingStatus === "posting"
                        ? "Posting..."
                        : product.postingStatus === "failed"
                          ? "Retry Telegram"
                          : "Post to Telegram"}
                    </button>
                  )
                ) : null}
              </div>
              {product.publishError ? (
                <p className="font-medium text-red-600" role="alert">
                  {product.publishError}
                </p>
              ) : null}
            </div>
          ) : null}

          {product.contentStatus === "failed" || product.contentError ? (
            <div className="mt-2 space-y-2">
              <p className="font-medium text-red-600" role="alert">
                Content generation failed
              </p>
              {product.contentError &&
              product.contentError !==
                "Unable to generate content. Please try again." ? (
                <p className="text-xs text-red-600/90">{product.contentError}</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(generating)}
                  onClick={() => onGenerateContent(product.id)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 disabled:opacity-50"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => onStartManualContent(product.id)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700"
                >
                  Edit manually
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {approveError ? (
          <p className="text-sm font-medium text-red-600" role="alert">
            {approveError}
          </p>
        ) : null}

        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          {status === "pending" ? (
            <>
              <button
                type="button"
                onClick={handleApprove}
                className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                ✓ Approve
              </button>
              <button
                type="button"
                onClick={() => {
                  setApproveError(null);
                  onReject(product.id);
                }}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                Reject
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setApproveError(null);
                onUndo(product.id);
              }}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              Undo
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
