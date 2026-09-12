import { useEffect, useMemo, useRef, useState } from "react";
import type { ReviewProduct } from "../types/product";
import type { TikTokContent, TikTokFormatConfig, TikTokTone } from "../types/tiktok";
import type {
  TikTokContentPlan,
  TikTokPlanItem,
} from "../types/tiktokPlan";
import {
  createTikTokPlan,
  deleteTikTokPlan,
  fetchTikTokPlan,
  fetchTikTokPlans,
  fetchTikTokUsageWarnings,
  generateAllTikTokPlanItems,
  generateTikTokPlanItem,
  TikTokApiError,
  updateTikTokPlan,
} from "../services/tiktokApi";
import type { TikTokProductUsageWarning } from "../types/tiktok";

type TikTokPlannerPanelProps = {
  products: ReviewProduct[];
  formats: TikTokFormatConfig[];
  tone: TikTokTone;
  onOpenContent: (content: TikTokContent) => void;
};

function formatLabel(formats: TikTokFormatConfig[], id: string): string {
  return formats.find((f) => f.id === id)?.displayName ?? id;
}

export function TikTokPlannerPanel({
  products,
  formats,
  tone,
  onOpenContent,
}: TikTokPlannerPanelProps) {
  const approved = useMemo(
    () => products.filter((p) => p.approvalStatus === "approved"),
    [products],
  );

  const [plans, setPlans] = useState<TikTokContentPlan[]>([]);
  const [aiProvider, setAiProvider] = useState("gemini");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [postCount, setPostCount] = useState<3 | 4 | 5>(3);
  const [activePlan, setActivePlan] = useState<TikTokContentPlan | null>(null);
  const [productLabels, setProductLabels] = useState<Record<string, string>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [usageWarnings, setUsageWarnings] = useState<
    TikTokProductUsageWarning[]
  >([]);
  const planReviewRef = useRef<HTMLDivElement | null>(null);

  function buildProductLabels(productIds: string[]): Record<string, string> {
    const labels: Record<string, string> = {};
    for (const id of productIds) {
      const product = approved.find((p) => p.id === id);
      if (product) {
        labels[id] = product.name;
      }
    }
    return labels;
  }

  async function openPlan(planId: string) {
    setBusy(true);
    setError(null);
    try {
      const { plan, aiProvider: provider } = await fetchTikTokPlan(planId);
      setActivePlan(plan);
      setAiProvider(provider);
      setProductLabels((current) => ({
        ...current,
        ...buildProductLabels(plan.selectedProductIds),
      }));
      setPlans((current) => {
        const exists = current.some((p) => p.id === plan.id);
        return exists
          ? current.map((p) => (p.id === plan.id ? plan : p))
          : [plan, ...current];
      });
      requestAnimationFrame(() => {
        const el = planReviewRef.current;
        if (el && typeof el.scrollIntoView === "function") {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to open content plan.",
      );
    } finally {
      setBusy(false);
    }
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of approved) {
      const cat = p.finalCategory ?? p.category;
      if (cat) set.add(cat);
    }
    return [...set].sort();
  }, [approved]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return approved.filter((p) => {
      const cat = p.finalCategory ?? p.category ?? "";
      if (categoryFilter !== "all" && cat !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [approved, search, categoryFilter]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchTikTokPlans();
        if (!cancelled) {
          setPlans(data.plans);
          setAiProvider(data.aiProvider);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof TikTokApiError
              ? err.message
              : "Unable to load content plans.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (selectedIds.length === 0) {
      setUsageWarnings([]);
      return;
    }
    void (async () => {
      try {
        const warnings = await fetchTikTokUsageWarnings(selectedIds);
        if (!cancelled) setUsageWarnings(warnings);
      } catch {
        if (!cancelled) setUsageWarnings([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedIds]);

  function toggleProduct(id: string) {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id],
    );
  }

  function selectAll() {
    setSelectedIds(filteredProducts.map((p) => p.id));
  }

  function deselectAll() {
    setSelectedIds([]);
  }

  async function handleCreatePlan() {
    if (selectedIds.length < 2) {
      setError("Select at least 2 approved products for a content plan.");
      return;
    }
    if (selectedIds.length > 20) {
      setError("Please select 20 products or fewer for one content plan.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { plan, productLabels: labels, aiProvider: provider } =
        await createTikTokPlan({
          productIds: selectedIds,
          requestedPostCount: postCount,
        });
      setActivePlan(plan);
      setProductLabels(labels);
      setAiProvider(provider);
      setPlans((current) => [plan, ...current.filter((p) => p.id !== plan.id)]);
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to create content plan. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function persistPosts(posts: TikTokPlanItem[]) {
    if (!activePlan) return;
    const plan = await updateTikTokPlan(activePlan.id, { posts });
    setActivePlan(plan);
    setPlans((current) =>
      current.map((p) => (p.id === plan.id ? plan : p)),
    );
  }

  function updateItem(itemId: string, patch: Partial<TikTokPlanItem>) {
    if (!activePlan) return;
    const posts = activePlan.posts.map((p) =>
      p.id === itemId ? { ...p, ...patch } : p,
    );
    void (async () => {
      setBusy(true);
      setError(null);
      try {
        await persistPosts(posts);
        setEditingItemId(null);
      } catch (err) {
        setError(
          err instanceof TikTokApiError
            ? err.message
            : "Unable to update plan item.",
        );
      } finally {
        setBusy(false);
      }
    })();
  }

  function removeItem(itemId: string) {
    if (!activePlan) return;
    const posts = activePlan.posts
      .filter((p) => p.id !== itemId)
      .map((p, i) => ({ ...p, label: `Post ${i + 1}` }));
    void (async () => {
      setBusy(true);
      try {
        await persistPosts(posts);
      } catch (err) {
        setError(
          err instanceof TikTokApiError
            ? err.message
            : "Unable to remove plan item.",
        );
      } finally {
        setBusy(false);
      }
    })();
  }

  async function handleGenerateItem(itemId: string) {
    if (!activePlan) return;
    setBusy(true);
    setError(null);
    try {
      const { plan, content } = await generateTikTokPlanItem({
        planId: activePlan.id,
        itemId,
        tone,
      });
      setActivePlan(plan);
      setPlans((current) =>
        current.map((p) => (p.id === plan.id ? plan : p)),
      );
      onOpenContent(content);
    } catch (err) {
      const refreshed = await fetchTikTokPlans();
      const latest = refreshed.plans.find((p) => p.id === activePlan.id);
      if (latest) {
        setActivePlan(latest);
        setPlans(refreshed.plans);
      }
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to generate TikTok content.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateAll() {
    if (!activePlan) return;
    setBusy(true);
    setError(null);
    try {
      const { plan, results } = await generateAllTikTokPlanItems({
        planId: activePlan.id,
        tone,
      });
      setActivePlan(plan);
      setPlans((current) =>
        current.map((p) => (p.id === plan.id ? plan : p)),
      );
      // Trust persisted plan statuses over the batch result list — a post can
      // succeed even if a secondary link/patch result looked failed.
      const failedFromPlan = plan.posts.filter((p) => p.status === "failed");
      const failedFromResults = results.filter((r) => r.ok === false);
      const failedCount = Math.max(
        failedFromPlan.length,
        // Only count result failures that still match failed plan items.
        failedFromResults.filter((r) =>
          failedFromPlan.some((p) => p.id === r.itemId),
        ).length,
      );
      if (failedCount > 0) {
        setError(
          `${failedCount} post(s) failed. Retry is available on failed items.`,
        );
      } else {
        setError(null);
      }
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to generate planned posts.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(id: string) {
    setBusy(true);
    try {
      const plan = await updateTikTokPlan(id, { status: "archived" });
      setPlans((current) =>
        current.map((p) => (p.id === plan.id ? plan : p)),
      );
      if (activePlan?.id === id) {
        setActivePlan(plan);
      }
    } catch (err) {
      setError(
        err instanceof TikTokApiError ? err.message : "Unable to archive plan.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    try {
      await deleteTikTokPlan(id);
      setPlans((current) => current.filter((p) => p.id !== id));
      if (activePlan?.id === id) {
        setActivePlan(null);
      }
    } catch (err) {
      setError(
        err instanceof TikTokApiError ? err.message : "Unable to delete plan.",
      );
    } finally {
      setBusy(false);
      setConfirmDeleteId(null);
    }
  }

  const productName = (id: string) =>
    productLabels[id] ??
    approved.find((p) => p.id === id)?.name ??
    id;

  return (
    <div className="space-y-6" data-testid="tiktok-planner">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-stone-900">
            Content Planner
          </h3>
          <p className="text-sm text-stone-600">
            Turn approved products into several varied TikTok post ideas. AI:{" "}
            <span className="font-semibold capitalize">{aiProvider}</span>
          </p>
        </div>
      </div>

      {error ? (
        <p className="text-sm font-medium text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <h4 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
            Select products
          </h4>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={selectAll}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold"
            >
              Select all
            </button>
            <button
              type="button"
              onClick={deselectAll}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold"
            >
              Deselect all
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="search"
              aria-label="Search planner products"
              placeholder="Search products"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-10 rounded-lg border border-stone-300 px-3 text-sm"
            />
            <select
              aria-label="Filter planner category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-10 rounded-lg border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          {approved.length === 0 ? (
            <p className="text-sm text-stone-500">
              No approved products yet.
            </p>
          ) : (
            <ul className="max-h-64 space-y-2 overflow-auto" data-testid="tiktok-planner-products">
              {filteredProducts.map((product) => (
                <li key={product.id}>
                  <label className="flex items-start gap-2 text-sm text-stone-800">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(product.id)}
                      onChange={() => toggleProduct(product.id)}
                      className="mt-0.5 size-4"
                    />
                    <span>
                      <span className="font-medium">{product.name}</span>
                      {product.finalCategory || product.category ? (
                        <span className="text-stone-500">
                          {" "}
                          · {product.finalCategory ?? product.category}
                        </span>
                      ) : null}
                      {usageWarnings.some((w) => w.productId === product.id) ? (
                        <span className="mt-0.5 block text-xs text-amber-800">
                          This product was used recently.
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {usageWarnings.length > 0 ? (
            <div
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
              data-testid="tiktok-planner-usage-warning"
              role="status"
            >
              <p className="font-semibold">
                Some selected products were used in a TikTok post recently.
              </p>
            </div>
          ) : null}

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-stone-700">
              Number of posts
            </span>
            <select
              aria-label="Requested post count"
              value={postCount}
              onChange={(e) =>
                setPostCount(Number(e.target.value) as 3 | 4 | 5)
              }
              className="min-h-10 rounded-lg border border-stone-300 bg-white px-3"
            >
              <option value={3}>3 posts</option>
              <option value={4}>4 posts</option>
              <option value={5}>5 posts</option>
            </select>
          </label>

          <button
            type="button"
            disabled={busy || selectedIds.length < 2}
            onClick={() => void handleCreatePlan()}
            className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            data-testid="tiktok-create-plan"
          >
            {busy ? "Creating plan..." : "Create Content Plan"}
          </button>
          <p className="text-xs text-stone-500">
            Select 2–20 products. This uses AI once to propose ideas — not
            publish anything.
          </p>
        </div>

        <div
          ref={planReviewRef}
          className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
              Plan review
            </h4>
            {activePlan ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateAll()}
                className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                data-testid="tiktok-generate-all"
              >
                Generate All
              </button>
            ) : null}
          </div>

          {!activePlan ? (
            <p className="text-sm text-stone-500" data-testid="tiktok-planner-empty">
              Your content plan will appear here after you create one.
            </p>
          ) : (
            <ul className="space-y-3" data-testid="tiktok-plan-cards">
              {activePlan.posts.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-stone-100 bg-stone-50 p-3"
                  data-testid={`tiktok-plan-item-${item.id}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
                        {item.label}
                      </p>
                      <p className="font-semibold text-stone-900">
                        {formatLabel(formats, item.format)}
                      </p>
                      <p className="text-xs capitalize text-stone-500">
                        Status: {item.status}
                        {item.error ? ` — ${item.error}` : ""}
                      </p>
                    </div>
                  </div>

                  {editingItemId === item.id ? (
                    <div className="mt-3 space-y-2">
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="font-medium">Format</span>
                        <select
                          aria-label={`Edit format for ${item.label}`}
                          defaultValue={item.format}
                          onChange={(e) =>
                            updateItem(item.id, {
                              format: e.target.value as TikTokPlanItem["format"],
                            })
                          }
                          className="min-h-9 rounded-lg border border-stone-300 bg-white px-2"
                        >
                          {formats
                            .filter(
                              (f) =>
                                item.productIds.length >= f.minProducts &&
                                item.productIds.length <= f.maxProducts,
                            )
                            .map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.displayName}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="font-medium">Hook</span>
                        <input
                          aria-label={`Edit hook for ${item.label}`}
                          defaultValue={item.hook}
                          onBlur={(e) =>
                            updateItem(item.id, { hook: e.target.value })
                          }
                          className="rounded-lg border border-stone-300 px-2 py-1.5"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="font-medium">Why / notes</span>
                        <textarea
                          aria-label={`Edit reason for ${item.label}`}
                          defaultValue={item.reason}
                          onBlur={(e) =>
                            updateItem(item.id, { reason: e.target.value })
                          }
                          rows={2}
                          className="rounded-lg border border-stone-300 px-2 py-1.5"
                        />
                      </label>
                      <button
                        type="button"
                        className="text-xs font-semibold text-stone-600 underline"
                        onClick={() => setEditingItemId(null)}
                      >
                        Done
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1 text-sm">
                      <p>
                        <span className="font-medium text-stone-700">
                          Products:
                        </span>{" "}
                        {item.productIds.map(productName).join(", ")}
                      </p>
                      <p>
                        <span className="font-medium text-stone-700">Hook:</span>{" "}
                        {item.hook}
                      </p>
                      <p className="text-stone-600">
                        <span className="font-medium text-stone-700">Why:</span>{" "}
                        {item.reason}
                      </p>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setEditingItemId(item.id)}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => removeItem(item.id)}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      disabled={busy || item.status === "complete"}
                      onClick={() => void handleGenerateItem(item.id)}
                      className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {item.status === "failed"
                        ? "Retry"
                        : item.status === "complete"
                          ? "Generated"
                          : item.status === "generating" ||
                              item.status === "waiting"
                            ? "Generating..."
                            : "Generate Post"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div
        className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
        data-testid="tiktok-plans-library"
      >
        <h4 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
          Content Plans
        </h4>
        {plans.length === 0 ? (
          <p className="text-sm text-stone-500">No content plans yet.</p>
        ) : (
          <ul className="space-y-2">
            {plans.map((plan) => {
              const generated = plan.posts.filter(
                (p) => p.status === "complete" || p.generatedContentId,
              ).length;
              return (
                <li
                  key={plan.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50 px-3 py-2"
                  data-testid={`tiktok-plan-row-${plan.id}`}
                >
                  <div className="text-sm">
                    <p className="font-semibold text-stone-900">
                      {plan.posts.length} posts ·{" "}
                      {plan.selectedProductIds.length} products ·{" "}
                      <span className="capitalize">{plan.status}</span>
                    </p>
                    <p className="text-xs text-stone-500">
                      Created {new Date(plan.createdAt).toLocaleString()} ·
                      Generated {generated}/{plan.posts.length}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void openPlan(plan.id)}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void openPlan(plan.id)}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      Continue
                    </button>
                    {plan.status !== "archived" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleArchive(plan.id)}
                        className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                      >
                        Archive
                      </button>
                    ) : null}
                    {confirmDeleteId === plan.id ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(plan.id)}
                        className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800"
                        data-testid={`tiktok-confirm-delete-plan-${plan.id}`}
                      >
                        Confirm Delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(plan.id)}
                        className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
