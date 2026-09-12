import { useEffect, useMemo, useRef, useState } from "react";
import { AppNav } from "../components/AppNav";
import { ImportForm } from "../components/ImportForm";
import { ProductGrid } from "../components/ProductGrid";
import { StatusFilters } from "../components/StatusFilters";
import { ClassifyApiError, classifyProduct } from "../services/classifyApi";
import {
  GenerateContentApiError,
  generateSocialContent,
} from "../services/generateContentApi";
import { ImportApiError, importSharedCart } from "../services/importApi";
import { calculateLandedCost } from "../services/pricing";
import { fetchSettings } from "../services/settingsApi";
import {
  patchProduct as persistProduct,
  fetchProducts,
  ProductsApiError,
} from "../services/productsApi";
import {
  PublishTelegramApiError,
  publishToTelegram,
} from "../services/telegramPublishApi";
import {
  PublishInstagramApiError,
  publishToInstagram,
} from "../services/instagramPublishApi";
import { fetchPlatformsStatus } from "../services/platformsApi";
import { fetchTikTokContents } from "../services/tiktokApi";
import {
  PIPELINE_CONCURRENCY,
  runWithConcurrency,
} from "../lib/runWithConcurrency";
import {
  getApprovedProducts,
  isInstagramPublished,
  isProductPublished,
  type PlatformConnectionStatus,
} from "../lib/dashboardProducts";
import type { ReviewFilter } from "../types/approval";
import type {
  CategoryConfig,
  PricingSettings,
  ProductCategory,
  ReviewProduct,
  SocialContentSettings,
} from "../types/product";
import { DashboardPage } from "./DashboardPage";
import { SettingsPage } from "./SettingsPage";
import { TikTokStudioPage } from "./TikTokStudioPage";
import { DEFAULT_SOCIAL_CONTENT_SETTINGS } from "../services/settingsApi";

type AppView = "import" | "dashboard" | "settings" | "tiktok";
type TikTokContentSummary = {
  id: string;
  status: string;
  productIds: string[];
};

function withFinalCategory(
  product: ReviewProduct,
  finalCategory: ProductCategory | null,
  pricing: PricingSettings,
  categories: CategoryConfig[],
): ReviewProduct {
  const landedCost =
    finalCategory === null
      ? null
      : calculateLandedCost(
          product.salePrice,
          finalCategory,
          pricing,
          categories,
        );
  return {
    ...product,
    finalCategory,
    category: finalCategory,
    landedCost,
    calculatedPrice: landedCost,
    sellingPrice: null,
    showCategoryOverride: false,
  };
}

function toReviewProduct(
  product: ReviewProduct | (ReviewProduct & Record<string, unknown>),
): ReviewProduct {
  const approvalStatus = product.approvalStatus ?? "pending";
  const socialContent = product.socialContent ?? null;
  const published = Boolean(product.published);
  const postingStatus = product.postingStatus ?? "not_posted";
  const hasAi = Boolean(product.aiCategory || product.finalCategory);

  return {
    ...product,
    landedCost: product.landedCost ?? product.calculatedPrice ?? null,
    calculatedPrice: product.calculatedPrice ?? product.landedCost ?? null,
    sellingPrice: product.sellingPrice ?? null,
    aiCategory: product.aiCategory ?? null,
    aiConfidence: product.aiConfidence ?? null,
    aiReason: product.aiReason ?? null,
    finalCategory: product.finalCategory ?? null,
    approvalStatus,
    reviewStatus: product.reviewStatus ?? approvalStatus,
    published,
    classificationStatus: hasAi
      ? "success"
      : product.classificationStatus ?? "idle",
    contentStatus: socialContent
      ? "success"
      : product.contentStatus ?? "idle",
    classifying: false,
    classifyError: null,
    showCategoryOverride: false,
    socialContent,
    generatingContent: false,
    contentError: null,
    editingContent: false,
    postingStatus,
    publishError: null,
    telegramPost: product.telegramPost ?? null,
    instagramPublished: Boolean(product.instagramPublished),
    instagramPostingStatus: product.instagramPostingStatus ?? "idle",
    instagramMediaId: product.instagramMediaId ?? null,
    instagramPublishedAt: product.instagramPublishedAt ?? null,
    instagramError: product.instagramError ?? null,
    instagramPublishError: null,
  };
}

function needsAutoPipeline(product: ReviewProduct): boolean {
  if (product.published || product.approvalStatus !== "pending") {
    return false;
  }
  if (product.socialContent) {
    return false;
  }
  return true;
}

function needsContentOnly(product: ReviewProduct): boolean {
  return Boolean(
    product.finalCategory &&
      !product.socialContent &&
      product.approvalStatus === "pending" &&
      !product.published,
  );
}

function categoryName(
  categories: CategoryConfig[],
  id: string | null | undefined,
): string | null {
  if (!id) {
    return null;
  }
  return categories.find((c) => c.id === id)?.name ?? id;
}

export function HomePage() {
  const [products, setProducts] = useState<ReviewProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [view, setView] = useState<AppView>("import");
  const [pricing, setPricing] = useState<PricingSettings>({
    shipmentMultiplier: 130,
  });
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [social, setSocial] = useState<SocialContentSettings>(
    DEFAULT_SOCIAL_CONTENT_SETTINGS,
  );
  const [pipelineConcurrency, setPipelineConcurrency] = useState(
    PIPELINE_CONCURRENCY,
  );
  const [platformStatus, setPlatformStatus] =
    useState<PlatformConnectionStatus | null>(null);
  const [tiktokContents, setTiktokContents] = useState<TikTokContentSummary[]>(
    [],
  );
  const productsRef = useRef(products);
  productsRef.current = products;

  useEffect(() => {
    if (view !== "dashboard") {
      return;
    }
    let cancelled = false;
    void fetchTikTokContents()
      .then((contents) => {
        if (cancelled) return;
        setTiktokContents(
          contents.map((c) => ({
            id: c.id,
            status: c.status,
            productIds: c.productIds,
          })),
        );
      })
      .catch(() => {
        // TikTok summary is optional for dashboard.
      });
    return () => {
      cancelled = true;
    };
  }, [view]);

  useEffect(() => {
    let cancelled = false;

    void fetch("/api/health")
      .then(async (response) => {
        if (!response.ok) {
          return;
        }
        const data = (await response.json()) as { aiProvider?: string };
        if (cancelled) {
          return;
        }
        // Local Ollama handles one request at a time better; parallel calls queue and time out.
        if (data.aiProvider === "ollama") {
          setPipelineConcurrency(1);
        }
      })
      .catch(() => {
        // Health is optional for UI boot.
      });

    void fetchPlatformsStatus()
      .then((status) => {
        if (!cancelled) setPlatformStatus(status);
      })
      .catch(() => {
        // Optional for UI boot.
      });

    void fetchSettings()
      .then((settings) => {
        if (cancelled) {
          return;
        }
        setPricing(settings.pricing);
        setCategories(settings.categories);
        setSocial(settings.social);
      })
      .catch(() => {
        // Settings load failure should not block import UI.
      });

    void fetchProducts()
      .then((list) => {
        if (cancelled) {
          return;
        }
        // Never clobber an in-progress import / local session with a stale empty load.
        setProducts((current) => {
          if (current.length > 0) {
            return current;
          }
          return list.map((product) => toReviewProduct(product));
        });
        if (list.length > 0) {
          setImported(true);
        }
      })
      .catch(() => {
        // Empty local state if products cannot be loaded yet.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => {
    let approved = 0;
    let rejected = 0;
    let pending = 0;
    for (const product of products) {
      if (product.approvalStatus === "approved") {
        approved += 1;
      } else if (product.approvalStatus === "rejected") {
        rejected += 1;
      } else {
        pending += 1;
      }
    }
    return { approved, rejected, pending, total: products.length };
  }, [products]);

  const approvedCount = useMemo(
    () => getApprovedProducts(products).length,
    [products],
  );

  const visibleProducts = useMemo(() => {
    if (filter === "all") {
      return products;
    }
    return products.filter((product) => product.approvalStatus === filter);
  }, [products, filter]);

  const assignedCategoryIds = useMemo(
    () =>
      products
        .map((p) => p.finalCategory)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    [products],
  );

  function patchLocal(
    productId: string,
    updater: (product: ReviewProduct) => ReviewProduct,
  ) {
    setProducts((current) =>
      current.map((product) =>
        product.id === productId ? updater(product) : product,
      ),
    );
  }

  async function persistPatch(
    productId: string,
    patch: Parameters<typeof persistProduct>[1],
  ): Promise<boolean> {
    try {
      await persistProduct(productId, patch);
      // Apply the patch we sent. Do not replace the whole product from the
      // response — sparse/partial echoes must not wipe AI or other fields.
      patchLocal(productId, (current) => {
        const next: ReviewProduct = {
          ...current,
          ...patch,
          category:
            patch.finalCategory !== undefined
              ? patch.finalCategory
              : current.category,
          reviewStatus:
            patch.approvalStatus !== undefined
              ? patch.approvalStatus
              : current.reviewStatus,
          calculatedPrice:
            patch.landedCost !== undefined
              ? patch.landedCost
              : current.calculatedPrice,
        };
        return toReviewProduct(next);
      });
      return true;
    } catch (err) {
      setError(
        err instanceof ProductsApiError
          ? err.message
          : "Database unavailable. Product was not saved.",
      );
      return false;
    }
  }

  async function runContentGeneration(
    productId: string,
    productSnapshot: ReviewProduct,
    cats: CategoryConfig[],
  ) {
    patchLocal(productId, (product) => ({
      ...product,
      generatingContent: true,
      contentStatus: "loading",
      contentError: null,
      editingContent: false,
    }));

    try {
      const result = await generateSocialContent(
        productSnapshot,
        categoryName(cats, productSnapshot.finalCategory ?? productSnapshot.aiCategory),
      );
      patchLocal(productId, (product) => ({
        ...product,
        generatingContent: false,
        contentStatus: "success",
        contentError: null,
        socialContent: result,
      }));
      await persistPatch(productId, {
        socialContent: result,
        generatedContent: result,
      });
    } catch (err) {
      patchLocal(productId, (product) => ({
        ...product,
        generatingContent: false,
        contentStatus: "failed",
        contentError:
          err instanceof GenerateContentApiError
            ? err.message
            : "Unable to generate content. Please try again.",
      }));
    }
  }

  async function runClassificationPipeline(
    productSeed: ReviewProduct,
    cats: CategoryConfig[],
    pricingSettings: PricingSettings,
  ) {
    const productId = productSeed.id;

    if (needsContentOnly(productSeed) && productSeed.finalCategory) {
      await runContentGeneration(productId, productSeed, cats);
      return;
    }

    patchLocal(productId, (product) => ({
      ...product,
      classifying: true,
      classificationStatus: "loading",
      classifyError: null,
    }));

    try {
      const result = await classifyProduct(productSeed);
      const priced = withFinalCategory(
        {
          ...productSeed,
          classifying: false,
          classificationStatus: "success",
          classifyError: null,
          aiCategory: result.category,
          aiConfidence: result.confidence,
          aiReason: result.reason,
        },
        result.category,
        pricingSettings,
        cats,
      );
      patchLocal(productId, () => priced);
      await persistPatch(productId, {
        aiCategory: result.category,
        aiConfidence: result.confidence,
        aiReason: result.reason,
        finalCategory: priced.finalCategory,
        landedCost: priced.landedCost,
      });
      await runContentGeneration(productId, priced, cats);
    } catch (err) {
      patchLocal(productId, (product) => ({
        ...product,
        classifying: false,
        classificationStatus: "failed",
        classifyError:
          err instanceof ClassifyApiError
            ? err.message
            : "Classification failed",
        aiCategory: null,
        aiConfidence: null,
        aiReason: null,
        finalCategory: null,
        category: null,
        landedCost: null,
        calculatedPrice: null,
      }));
    }
  }

  async function handleImport(url: string) {
    setLoading(true);
    setError(null);
    setImported(false);
    setFilter("all");
    try {
      const settings = await fetchSettings().catch(() => ({
        pricing,
        categories,
        social,
      }));
      setPricing(settings.pricing);
      setCategories(settings.categories);
      setSocial(settings.social);

      const result = await importSharedCart(url);
      const reviewed = result.products.map((product) =>
        toReviewProduct(product as ReviewProduct),
      );
      setProducts(reviewed);
      setImported(true);
      setLoading(false);

      const pipelineTargets = reviewed.filter(needsAutoPipeline);
      void runWithConcurrency(
        pipelineTargets,
        pipelineConcurrency,
        async (product) => {
          await runClassificationPipeline(
            product,
            settings.categories,
            settings.pricing,
          );
        },
      );
    } catch (err) {
      if (err instanceof ImportApiError) {
        setError(err.message);
      } else {
        setError("Import failed");
      }
      setLoading(false);
    }
  }

  async function handleClassify(productId: string) {
    const target = products.find((p) => p.id === productId);
    if (!target) {
      return;
    }
    await runClassificationPipeline(target, categories, pricing);
  }

  async function handleGenerateContent(productId: string) {
    const target = productsRef.current.find((p) => p.id === productId);
    if (!target || target.generatingContent) {
      return;
    }
    await runContentGeneration(productId, target, categories);
  }

  async function handleFinalCategoryChange(
    productId: string,
    finalCategory: ProductCategory | null,
  ) {
    const current = productsRef.current.find((p) => p.id === productId);
    if (!current) {
      return;
    }
    const priced = withFinalCategory(
      current,
      finalCategory,
      pricing,
      categories,
    );
    patchLocal(productId, () => priced);
    await persistPatch(productId, {
      finalCategory: priced.finalCategory,
      landedCost: priced.landedCost,
    });
  }

  async function handleApprovalChange(
    productId: string,
    approvalStatus: ReviewProduct["approvalStatus"],
  ) {
    const ok = await persistPatch(productId, { approvalStatus });
    if (!ok) {
      return;
    }
  }

  async function handleSocialContentFieldChange(
    productId: string,
    field: "title" | "caption",
    value: string,
  ) {
    patchLocal(productId, (product) => {
      if (!product.socialContent) {
        return product;
      }
      return {
        ...product,
        socialContent: {
          ...product.socialContent,
          [field]: value,
        },
      };
    });
  }

  async function handleToggleContentEdit(productId: string, editing: boolean) {
    const current = productsRef.current.find((p) => p.id === productId);
    patchLocal(productId, (product) => ({
      ...product,
      editingContent: editing,
    }));
    if (!editing && current?.socialContent) {
      await persistPatch(productId, {
        socialContent: current.socialContent,
      });
    }
  }

  async function handlePublishTelegram(productId: string): Promise<void> {
    const target = productsRef.current.find((p) => p.id === productId);
    if (
      !target ||
      target.approvalStatus !== "approved" ||
      isProductPublished(target) ||
      !target.socialContent?.caption?.trim() ||
      target.postingStatus === "posting"
    ) {
      return;
    }

    const hasImage = Boolean(
      target.primaryImage ||
        (Array.isArray(target.images) && target.images.length > 0),
    );
    if (!hasImage) {
      patchLocal(productId, (product) => ({
        ...product,
        publishError: "Product image is required for Telegram publishing.",
        postingStatus: "failed",
      }));
      return;
    }

    const caption = target.socialContent.caption;

    patchLocal(productId, (product) => ({
      ...product,
      postingStatus: "posting",
      publishError: null,
    }));

    try {
      const result = await publishToTelegram({
        product: target,
        approvalStatus: "approved",
        caption,
      });
      patchLocal(productId, (product) => ({
        ...product,
        postingStatus: "posted",
        published: true,
        publishError: null,
        telegramPost: {
          status: "posted",
          messageId: result.messageId,
        },
      }));
    } catch (err) {
      patchLocal(productId, (product) => ({
        ...product,
        postingStatus: "failed",
        published: false,
        publishError:
          err instanceof PublishTelegramApiError
            ? err.message
            : "Unable to post to Telegram. Please try again.",
      }));
    }
  }

  async function handlePublishInstagram(productId: string): Promise<void> {
    const target = productsRef.current.find((p) => p.id === productId);
    if (
      !target ||
      target.approvalStatus !== "approved" ||
      isInstagramPublished(target) ||
      !target.socialContent?.caption?.trim() ||
      target.instagramPostingStatus === "posting"
    ) {
      return;
    }

    const hasImage = Boolean(
      target.primaryImage ||
        (Array.isArray(target.images) && target.images.length > 0),
    );
    if (!hasImage) {
      patchLocal(productId, (product) => ({
        ...product,
        instagramPublishError:
          "Instagram publishing requires at least one image.",
        instagramPostingStatus: "failed",
        instagramPublished: false,
      }));
      return;
    }

    const caption = target.socialContent.caption;

    patchLocal(productId, (product) => ({
      ...product,
      instagramPostingStatus: "posting",
      instagramPublishError: null,
      instagramError: null,
    }));

    try {
      const result = await publishToInstagram({
        product: target,
        approvalStatus: "approved",
        caption,
      });
      patchLocal(productId, (product) => ({
        ...product,
        instagramPostingStatus: "published",
        instagramPublished: true,
        instagramMediaId: result.mediaId,
        instagramPublishedAt: new Date().toISOString(),
        instagramPublishError: null,
        instagramError: null,
      }));
    } catch (err) {
      patchLocal(productId, (product) => ({
        ...product,
        instagramPostingStatus: "failed",
        instagramPublished: false,
        instagramPublishError:
          err instanceof PublishInstagramApiError
            ? err.message
            : "Unable to post to Instagram. Please try again.",
      }));
    }
  }

  function renderNav() {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-semibold tracking-[0.2em] text-stone-500 uppercase">
          V0.8
        </p>
        <AppNav
          view={view}
          onChange={setView}
          approvedCount={approvedCount}
        />
      </div>
    );
  }

  if (view === "settings") {
    return (
      <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {renderNav()}
        <SettingsPage
          pricing={pricing}
          categories={categories}
          social={social}
          assignedCategoryIds={assignedCategoryIds}
          onSettingsChange={(next) => {
            setPricing(next.pricing);
            setCategories(next.categories);
            setSocial(next.social);
          }}
          onBack={() => setView("import")}
        />
      </main>
    );
  }

  if (view === "tiktok") {
    return (
      <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {renderNav()}
        <TikTokStudioPage
          products={products}
          onBack={() => setView("dashboard")}
        />
      </main>
    );
  }

  if (view === "dashboard") {
    return (
      <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {renderNav()}
        <DashboardPage
          products={products}
          categories={categories}
          platformStatus={platformStatus}
          tiktokContents={tiktokContents}
          onFinalCategoryChange={handleFinalCategoryChange}
          onSocialCaptionChange={(id, caption) =>
            void handleSocialContentFieldChange(id, "caption", caption)
          }
          onSocialTitleChange={(id, title) =>
            void handleSocialContentFieldChange(id, "title", title)
          }
          onToggleContentEdit={(id, editing) =>
            void handleToggleContentEdit(id, editing)
          }
          onGenerateContent={handleGenerateContent}
          onPublishTelegram={handlePublishTelegram}
          onPublishInstagram={handlePublishInstagram}
          onOpenTikTokStudio={() => {
            void fetchTikTokContents()
              .then((contents) => {
                setTiktokContents(
                  contents.map((c) => ({
                    id: c.id,
                    status: c.status,
                    productIds: c.productIds,
                  })),
                );
              })
              .catch(() => undefined);
            setView("tiktok");
          }}
        />
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {renderNav()}
      <header className="mb-8 space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">
          SHEIN Importer
        </h1>
        <p className="max-w-2xl text-base text-stone-600">
          Import products, auto-classify, calculate landed cost, and approve
          items for the dashboard.
        </p>
      </header>

      <section className="mb-8 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
        <ImportForm disabled={loading} onSubmitUrl={handleImport} />
        {loading ? (
          <p className="mt-4 text-sm text-stone-600" role="status">
            Importing products...
          </p>
        ) : null}
        {error ? (
          <p className="mt-4 text-sm font-medium text-red-600" role="alert">
            {error}
          </p>
        ) : null}
        {imported && !loading ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm font-medium text-stone-700">
              {counts.total} products imported — classifying automatically
            </p>
            <div
              className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-600"
              aria-label="Approval counters"
            >
              <span>Approved: {counts.approved}</span>
              <span>Rejected: {counts.rejected}</span>
              <span>Pending: {counts.pending}</span>
            </div>
            <StatusFilters value={filter} onChange={setFilter} />
          </div>
        ) : null}
      </section>

      {products.length > 0 ? (
        visibleProducts.length > 0 ? (
          <ProductGrid
            products={visibleProducts}
            categories={categories}
            onFinalCategoryChange={handleFinalCategoryChange}
            onToggleOverride={(id, show) =>
              patchLocal(id, (product) => ({
                ...product,
                showCategoryOverride: show,
              }))
            }
            onClassify={handleClassify}
            onGenerateContent={handleGenerateContent}
            onStartManualContent={(id) =>
              patchLocal(id, (product) => ({
                ...product,
                contentStatus: "success",
                contentError: null,
                editingContent: true,
                socialContent: product.socialContent ?? {
                  title: product.name,
                  body: "",
                  caption: "",
                },
              }))
            }
            onPublishTelegram={handlePublishTelegram}
            onSocialCaptionChange={(id, caption) =>
              void handleSocialContentFieldChange(id, "caption", caption)
            }
            onToggleContentEdit={(id, editing) =>
              void handleToggleContentEdit(id, editing)
            }
            onApprove={(id) => void handleApprovalChange(id, "approved")}
            onReject={(id) => void handleApprovalChange(id, "rejected")}
            onUndo={(id) => void handleApprovalChange(id, "pending")}
          />
        ) : (
          <p className="text-sm text-stone-600">
            No products in this filter.
          </p>
        )
      ) : null}
    </main>
  );
}
