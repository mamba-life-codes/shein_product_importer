import { useEffect, useMemo, useState } from "react";
import { DashboardProductCard } from "../components/DashboardProductCard";
import {
  canPublishInstagram,
  canPublishProduct,
  filterDashboardProducts,
  getDashboardSummary,
  pruneSelection,
  resolveTikTokStateForProduct,
  type DashboardStatusFilter,
  type PlatformConnectionStatus,
} from "../lib/dashboardProducts";
import type {
  CategoryConfig,
  ProductCategory,
  ReviewProduct,
} from "../types/product";

type TikTokContentSummary = {
  id: string;
  status: string;
  productIds: string[];
};

type DashboardPageProps = {
  products: ReviewProduct[];
  categories: CategoryConfig[];
  platformStatus: PlatformConnectionStatus | null;
  tiktokContents: TikTokContentSummary[];
  onFinalCategoryChange: (
    productId: string,
    finalCategory: ProductCategory | null,
  ) => void;
  onSocialCaptionChange: (productId: string, caption: string) => void;
  onSocialTitleChange: (productId: string, title: string) => void;
  onToggleContentEdit: (productId: string, editing: boolean) => void;
  onGenerateContent: (productId: string) => void;
  onPublishTelegram: (productId: string) => Promise<void> | void;
  onPublishInstagram: (productId: string) => Promise<void> | void;
  onOpenTikTokStudio: (productId: string) => void;
};

const STATUS_OPTIONS: { id: DashboardStatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "approved", label: "Approved" },
  { id: "published", label: "Published" },
  { id: "unpublished", label: "Unpublished" },
];

export function DashboardPage({
  products,
  categories,
  platformStatus,
  tiktokContents,
  onFinalCategoryChange,
  onSocialCaptionChange,
  onSocialTitleChange,
  onToggleContentEdit,
  onGenerateContent,
  onPublishTelegram,
  onPublishInstagram,
  onOpenTikTokStudio,
}: DashboardPageProps) {
  const [statusFilter, setStatusFilter] =
    useState<DashboardStatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string | "all">("all");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState<"telegram" | "instagram" | null>(
    null,
  );
  const [bulkError, setBulkError] = useState<string | null>(null);

  const summary = useMemo(() => getDashboardSummary(products), [products]);

  const enabledCategories = useMemo(
    () => categories.filter((category) => category.enabled),
    [categories],
  );

  const visibleProducts = useMemo(
    () =>
      filterDashboardProducts(products, {
        status: statusFilter,
        categoryId: categoryFilter,
        search,
      }),
    [products, statusFilter, categoryFilter, search],
  );

  const visibleIds = useMemo(
    () => visibleProducts.map((product) => product.id),
    [visibleProducts],
  );

  useEffect(() => {
    setSelectedIds((current) => pruneSelection(current, visibleIds));
  }, [visibleIds]);

  const allVisibleSelected =
    visibleProducts.length > 0 &&
    visibleProducts.every((product) => selectedIds.includes(product.id));

  const selectedTelegramPublishable = visibleProducts.filter(
    (product) =>
      selectedIds.includes(product.id) && canPublishProduct(product),
  );

  const selectedInstagramPublishable = visibleProducts.filter(
    (product) =>
      selectedIds.includes(product.id) &&
      canPublishInstagram(product) &&
      Boolean(platformStatus?.instagram.configured),
  );

  function toggleSelected(productId: string, selected: boolean) {
    setSelectedIds((current) => {
      if (selected) {
        return current.includes(productId) ? current : [...current, productId];
      }
      return current.filter((id) => id !== productId);
    });
  }

  function handleSelectAll() {
    if (allVisibleSelected) {
      setSelectedIds((current) =>
        current.filter((id) => !visibleIds.includes(id)),
      );
      return;
    }
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of visibleIds) {
        next.add(id);
      }
      return [...next];
    });
  }

  async function handleBulkTelegram() {
    if (selectedTelegramPublishable.length === 0 || bulkBusy) {
      return;
    }
    setBulkBusy("telegram");
    setBulkError(null);
    try {
      for (const product of selectedTelegramPublishable) {
        await onPublishTelegram(product.id);
      }
      setSelectedIds([]);
    } catch (error) {
      setBulkError(
        error instanceof Error
          ? error.message
          : "Bulk Telegram publish failed. Please try again.",
      );
    } finally {
      setBulkBusy(null);
    }
  }

  async function handleBulkInstagram() {
    if (selectedInstagramPublishable.length === 0 || bulkBusy) {
      return;
    }
    setBulkBusy("instagram");
    setBulkError(null);
    try {
      for (const product of selectedInstagramPublishable) {
        await onPublishInstagram(product.id);
      }
      setSelectedIds([]);
    } catch (error) {
      setBulkError(
        error instanceof Error
          ? error.message
          : "Bulk Instagram publish failed. Please try again.",
      );
    } finally {
      setBulkBusy(null);
    }
  }

  return (
    <section className="space-y-6" data-testid="dashboard-page">
      <div>
        <h2 className="text-2xl font-semibold text-stone-900">Dashboard</h2>
        <p className="mt-1 text-sm text-stone-600">
          Unified social publishing for approved products. Edit the shared
          caption once, then post to Telegram or Instagram, or open TikTok
          Studio.
        </p>
      </div>

      {platformStatus ? (
        <div
          className="flex flex-wrap gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm shadow-sm"
          data-testid="platform-connection-status"
        >
          <span>
            Telegram:{" "}
            <strong className="capitalize">
              {platformStatus.telegram.configured
                ? "Connected"
                : "Not connected"}
            </strong>
          </span>
          <span>
            Instagram:{" "}
            <strong className="capitalize">
              {platformStatus.instagram.configured
                ? "Connected"
                : "Not connected"}
            </strong>
          </span>
          <span>
            TikTok:{" "}
            <strong>Manual export</strong>
          </span>
        </div>
      ) : null}

      <div
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        aria-label="Dashboard summary"
      >
        {[
          { label: "Approved", value: summary.approved },
          { label: "Unpublished", value: summary.unpublished },
          { label: "Published", value: summary.published },
          { label: "Total", value: summary.total },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
          >
            <p className="text-xs font-medium tracking-wide text-stone-500 uppercase">
              {card.label}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2" aria-label="Status filters">
          {STATUS_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setStatusFilter(option.id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                statusFilter === option.id
                  ? "bg-stone-900 text-white"
                  : "border border-stone-300 text-stone-700"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1 text-sm">
            <span className="font-medium text-stone-600">Search</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name or SKU"
              aria-label="Search products"
              className="min-h-10 rounded-lg border border-stone-300 px-3"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:w-56">
            <span className="font-medium text-stone-600">Category</span>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(event) =>
                setCategoryFilter(
                  event.target.value === "all" ? "all" : event.target.value,
                )
              }
              className="min-h-10 rounded-lg border border-stone-300 bg-white px-3"
            >
              <option value="all">All</option>
              {enabledCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-3">
          <label className="flex items-center gap-2 text-sm font-medium text-stone-700">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              disabled={visibleProducts.length === 0}
              onChange={handleSelectAll}
              aria-label="Select all visible products"
            />
            Select All
          </label>
          <span className="text-sm text-stone-500">
            {selectedIds.length} selected · {visibleProducts.length} visible
          </span>
          {selectedTelegramPublishable.length > 0 ? (
            <button
              type="button"
              disabled={Boolean(bulkBusy)}
              onClick={() => void handleBulkTelegram()}
              className="rounded-lg bg-sky-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {bulkBusy === "telegram"
                ? "Publishing Telegram..."
                : `Publish Selected to Telegram (${selectedTelegramPublishable.length})`}
            </button>
          ) : null}
          {selectedInstagramPublishable.length > 0 ? (
            <button
              type="button"
              disabled={Boolean(bulkBusy)}
              onClick={() => void handleBulkInstagram()}
              className="rounded-lg bg-pink-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {bulkBusy === "instagram"
                ? "Publishing Instagram..."
                : `Publish Selected to Instagram (${selectedInstagramPublishable.length})`}
            </button>
          ) : null}
        </div>
        {bulkError ? (
          <p className="text-sm font-medium text-red-600" role="alert">
            {bulkError}
          </p>
        ) : null}
      </div>

      {visibleProducts.length === 0 ? (
        <p className="text-sm text-stone-600">
          No approved products match these filters.
        </p>
      ) : (
        <div className="space-y-4">
          {visibleProducts.map((product) => (
            <DashboardProductCard
              key={product.id}
              product={product}
              categories={categories}
              selected={selectedIds.includes(product.id)}
              platformStatus={platformStatus}
              tiktokState={resolveTikTokStateForProduct(
                product.id,
                tiktokContents,
              )}
              onToggleSelected={toggleSelected}
              onFinalCategoryChange={onFinalCategoryChange}
              onSocialCaptionChange={onSocialCaptionChange}
              onSocialTitleChange={onSocialTitleChange}
              onToggleContentEdit={onToggleContentEdit}
              onGenerateContent={onGenerateContent}
              onPublishTelegram={(id) => void onPublishTelegram(id)}
              onPublishInstagram={(id) => void onPublishInstagram(id)}
              onOpenTikTokStudio={onOpenTikTokStudio}
            />
          ))}
        </div>
      )}
    </section>
  );
}
