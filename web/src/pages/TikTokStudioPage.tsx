import { useEffect, useMemo, useState } from "react";
import type { ReviewProduct } from "../types/product";
import type {
  TikTokContent,
  TikTokContentStatus,
  TikTokFormatConfig,
  TikTokProductUsageWarning,
  TikTokSlide,
  TikTokTone,
} from "../types/tiktok";
import {
  deleteTikTokContent,
  downloadTikTokZip,
  fetchTikTokContents,
  fetchTikTokFormats,
  fetchTikTokUsageWarnings,
  generateTikTokContent,
  regenerateTikTokContent,
  renderTikTokContent,
  saveTikTokContent,
  TikTokApiError,
} from "../services/tiktokApi";
import { TikTokPlannerPanel } from "../components/TikTokPlannerPanel";

type TikTokStudioPageProps = {
  products: ReviewProduct[];
  onBack: () => void;
};

type BusyKind = "generate" | "preview" | "save" | "zip" | "status" | null;

const STATUS_FILTERS: Array<TikTokContentStatus | "all"> = [
  "all",
  "draft",
  "ready",
  "exported",
  "posted",
  "archived",
];

const STATUS_HELP: Record<TikTokContentStatus, string> = {
  draft: "Content is being created or edited.",
  ready: "Content has been generated/rendered and is ready to download.",
  exported: "The final ZIP has been successfully downloaded/generated.",
  posted: "You manually uploaded it to TikTok.",
  archived: "You no longer want it in the active content workflow.",
};

const TONE_LABELS: Record<TikTokTone, string> = {
  elegant: "Elegant",
  casual: "Casual",
  trendy: "Trendy",
  bold: "Bold",
  minimal: "Minimal",
};

function formatLabel(formats: TikTokFormatConfig[], id: string): string {
  return formats.find((f) => f.id === id)?.displayName ?? id;
}

function previewUrl(item: TikTokContent): string | null {
  const withImage =
    item.slides.find((s) => s.role === "product" && s.imageUrl) ??
    item.slides.find((s) => s.imageUrl);
  return withImage?.imageUrl ?? null;
}

function productNames(item: TikTokContent): string {
  if (item.products.length > 0) {
    return item.products.map((p) => p.name).join(", ");
  }
  return `${item.productIds.length} products`;
}

function contentSnapshot(input: {
  hook: string;
  description: string;
  cta: string;
  slides: TikTokSlide[];
}): string {
  return JSON.stringify({
    hook: input.hook,
    description: input.description,
    cta: input.cta,
    slides: input.slides.map((s) => ({
      id: s.id,
      headline: s.headline,
      subheadline: s.subheadline,
      role: s.role,
    })),
  });
}

function FieldHint({ children }: { children: string }) {
  return <p className="text-xs text-stone-500">{children}</p>;
}

function primaryBtnClass(disabled?: boolean) {
  return `rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50${
    disabled ? "" : ""
  }`;
}

function secondaryBtnClass() {
  return "rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 disabled:opacity-50";
}

export function TikTokStudioPage({ products, onBack }: TikTokStudioPageProps) {
  const approved = useMemo(
    () => products.filter((p) => p.approvalStatus === "approved"),
    [products],
  );

  const [formats, setFormats] = useState<TikTokFormatConfig[]>([]);
  const [tones, setTones] = useState<TikTokTone[]>([
    "elegant",
    "casual",
    "trendy",
    "bold",
    "minimal",
  ]);
  const [library, setLibrary] = useState<TikTokContent[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [formatPreference, setFormatPreference] = useState<string>("ai_choose");
  const [tone, setTone] = useState<TikTokTone>("trendy");
  const [active, setActive] = useState<TikTokContent | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [busy, setBusy] = useState<BusyKind>(null);
  const [error, setError] = useState<string | null>(null);
  const [hook, setHook] = useState("");
  const [description, setDescription] = useState("");
  const [cta, setCta] = useState("");
  const [slides, setSlides] = useState<TikTokSlide[]>([]);
  const [editBaseline, setEditBaseline] = useState("");
  const [usageWarnings, setUsageWarnings] = useState<TikTokProductUsageWarning[]>(
    [],
  );
  const [statusFilter, setStatusFilter] = useState<TikTokContentStatus | "all">(
    "all",
  );
  const [formatFilter, setFormatFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [confirmRegenerateId, setConfirmRegenerateId] = useState<string | null>(
    null,
  );
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [showStatusHelp, setShowStatusHelp] = useState(false);
  const [studioTab, setStudioTab] = useState<"library" | "planner">("library");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [f, c] = await Promise.all([
          fetchTikTokFormats(),
          fetchTikTokContents(),
        ]);
        if (!cancelled) {
          setFormats(f.formats);
          setTones(f.tones);
          setTone(f.defaultTone);
          setLibrary(c);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof TikTokApiError
              ? err.message
              : "Unable to load TikTok studio.",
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
    void (async () => {
      if (selectedIds.length === 0) {
        setUsageWarnings([]);
        return;
      }
      try {
        const warnings = await fetchTikTokUsageWarnings(selectedIds);
        if (!cancelled) {
          setUsageWarnings(warnings);
        }
      } catch {
        if (!cancelled) {
          setUsageWarnings([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedIds]);

  function syncEditor(content: TikTokContent) {
    const nextSlides = content.slides.map((s) => ({ ...s }));
    setActive(content);
    setHook(content.hook);
    setDescription(content.description);
    setCta(content.cta);
    setSlides(nextSlides);
    setSlideIndex(0);
    setEditBaseline(
      contentSnapshot({
        hook: content.hook,
        description: content.description,
        cta: content.cta,
        slides: nextSlides,
      }),
    );
    setConfirmRegenerateId(null);
  }

  function upsertLibrary(content: TikTokContent) {
    setLibrary((current) => [
      content,
      ...current.filter((c) => c.id !== content.id),
    ]);
  }

  function toggleProduct(id: string) {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id],
    );
  }

  function updateSlideField(
    index: number,
    field: "headline" | "subheadline",
    value: string,
  ) {
    setSlides((current) =>
      current.map((slide, i) =>
        i === index ? { ...slide, [field]: value } : slide,
      ),
    );
  }

  const hasManualEdits =
    Boolean(active) &&
    contentSnapshot({ hook, description, cta, slides }) !== editBaseline;

  const hasPreview = slides.some((s) => Boolean(s.imageUrl));
  const busyLabel =
    busy === "generate"
      ? "Generating with AI..."
      : busy === "preview"
        ? "Updating preview..."
        : busy === "save"
          ? "Saving..."
          : busy === "zip"
            ? "Creating ZIP..."
            : busy === "status"
              ? "Updating..."
              : null;

  async function handleGenerate() {
    if (selectedIds.length === 0) {
      setError("Select approved products to create TikTok content.");
      return;
    }
    setBusy("generate");
    setError(null);
    try {
      const { content, usageWarnings: warnings } = await generateTikTokContent({
        productIds: selectedIds,
        formatPreference,
        tone,
      });
      syncEditor(content);
      upsertLibrary(content);
      setUsageWarnings(warnings);
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to generate TikTok content.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleSave(status?: TikTokContentStatus) {
    if (!active) {
      return;
    }
    setBusy("save");
    setError(null);
    try {
      const content = await saveTikTokContent({
        id: active.id,
        hook,
        description,
        cta,
        slides,
        ...(status ? { status } : {}),
      });
      syncEditor(content);
      upsertLibrary(content);
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to save TikTok content.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleStatus(id: string, status: TikTokContentStatus) {
    setBusy("status");
    setError(null);
    try {
      const content = await saveTikTokContent({ id, status });
      upsertLibrary(content);
      if (active?.id === id) {
        syncEditor(content);
      }
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to update status.",
      );
    } finally {
      setBusy(null);
      setConfirmArchiveId(null);
      setMenuOpenId(null);
    }
  }

  async function runRegenerate(id?: string) {
    const target = id
      ? (library.find((c) => c.id === id) ?? active)
      : active;
    if (!target) {
      return;
    }
    setBusy("generate");
    setError(null);
    setConfirmRegenerateId(null);
    try {
      const content = await regenerateTikTokContent({
        id: target.id,
        formatPreference:
          formatPreference === "ai_choose" ? "ai_choose" : target.format,
        tone,
      });
      syncEditor(content);
      upsertLibrary(content);
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to regenerate TikTok content.",
      );
    } finally {
      setBusy(null);
      setMenuOpenId(null);
    }
  }

  function requestRegenerate(id?: string) {
    const targetId = id ?? active?.id;
    if (!targetId) {
      return;
    }
    const editingThis = active?.id === targetId;
    if (editingThis && hasManualEdits) {
      setConfirmRegenerateId(targetId);
      return;
    }
    void runRegenerate(targetId);
  }

  async function handleUpdatePreview() {
    if (!active) {
      return;
    }
    setBusy("preview");
    setError(null);
    try {
      // Persist text only (no AI) so preview uses latest edits
      const saved = await saveTikTokContent({
        id: active.id,
        hook,
        description,
        cta,
        slides,
      });
      const content = await renderTikTokContent(saved.id);
      syncEditor(content);
      upsertLibrary(content);
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to update preview.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleDownloadZip(id: string) {
    setBusy("zip");
    setError(null);
    try {
      await downloadTikTokZip(id);
      const contents = await fetchTikTokContents();
      setLibrary(contents);
      const updated = contents.find((c) => c.id === id);
      if (updated && active?.id === id) {
        syncEditor(updated);
      }
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to download ZIP.",
      );
    } finally {
      setBusy(null);
      setMenuOpenId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusy("status");
    setError(null);
    try {
      await deleteTikTokContent(id);
      setLibrary((current) => current.filter((c) => c.id !== id));
      if (active?.id === id) {
        setActive(null);
        setSlides([]);
        setEditBaseline("");
      }
    } catch (err) {
      setError(
        err instanceof TikTokApiError
          ? err.message
          : "Unable to delete TikTok content.",
      );
    } finally {
      setBusy(null);
      setConfirmDeleteId(null);
      setMenuOpenId(null);
    }
  }

  const filteredLibrary = useMemo(() => {
    const q = search.trim().toLowerCase();
    return library.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }
      if (formatFilter !== "all" && item.format !== formatFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      const haystack = [
        item.hook,
        item.description,
        item.cta,
        ...item.products.map((p) => p.name),
        ...item.productIds,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [library, statusFilter, formatFilter, search]);

  const slide = slides[slideIndex] ?? null;
  const isBusy = busy !== null;

  return (
    <section className="space-y-6" data-testid="tiktok-studio">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-stone-900">
            TikTok Content Studio
          </h2>
          <p className="text-sm text-stone-600">
            Select products → Generate with AI → Edit → Update Preview → Save →
            Download → Mark as Posted
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-semibold text-stone-700"
        >
          Back
        </button>
      </div>

      {error ? (
        <p className="text-sm font-medium text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      {busyLabel ? (
        <p className="text-sm font-medium text-stone-700" role="status" aria-live="polite">
          {busyLabel}
        </p>
      ) : null}

      <div
        className="flex flex-wrap gap-2 border-b border-stone-200 pb-3"
        role="tablist"
        aria-label="TikTok Studio sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === "library"}
          onClick={() => setStudioTab("library")}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
            studioTab === "library"
              ? "bg-stone-900 text-white"
              : "border border-stone-300 bg-white text-stone-700"
          }`}
          data-testid="tiktok-tab-library"
        >
          Content Library
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === "planner"}
          onClick={() => setStudioTab("planner")}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
            studioTab === "planner"
              ? "bg-stone-900 text-white"
              : "border border-stone-300 bg-white text-stone-700"
          }`}
          data-testid="tiktok-tab-planner"
        >
          Content Planner
        </button>
      </div>

      {studioTab === "planner" ? (
        <TikTokPlannerPanel
          products={products}
          formats={formats}
          tone={tone}
          onOpenContent={(content) => {
            syncEditor(content);
            upsertLibrary(content);
            setStudioTab("library");
          }}
        />
      ) : null}

      {studioTab === "library" ? (
      <>
      <div className="grid gap-6 xl:grid-cols-[minmax(280px,0.95fr)_minmax(320px,1.15fr)]">
        {/* Create */}
        <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
            1. Select products
          </h3>

          <div className="space-y-2">
            <p className="text-sm font-medium text-stone-700">Products</p>
            {approved.length === 0 ? (
              <p className="text-sm text-stone-500" data-testid="tiktok-empty-products">
                No approved products yet. Approve items from Import/Dashboard
                first.
              </p>
            ) : selectedIds.length === 0 ? (
              <>
                <p className="text-sm text-stone-500" data-testid="tiktok-empty-selection">
                  Select approved products to create TikTok content.
                </p>
                <ul className="max-h-64 space-y-2 overflow-auto">
                  {approved.map((product) => (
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
                          {product.finalCategory ? (
                            <span className="text-stone-500">
                              {" "}
                              · {product.finalCategory}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <ul className="max-h-64 space-y-2 overflow-auto">
                {approved.map((product) => (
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
                        {product.finalCategory ? (
                          <span className="text-stone-500">
                            {" "}
                            · {product.finalCategory}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {usageWarnings.length > 0 ? (
            <div
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
              data-testid="tiktok-usage-warning"
              role="status"
            >
              <p className="font-semibold">
                These products were used in a TikTok post recently.
              </p>
              <ul className="mt-1 space-y-1 text-xs">
                {usageWarnings.map((w) => (
                  <li key={`${w.productId}-${w.previousContentId}`}>
                    {w.productName} · {formatLabel(formats, w.previousFormat)} ·{" "}
                    {new Date(w.previousCreatedAt).toLocaleDateString()}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div
            className="grid gap-3 sm:grid-cols-2"
            data-testid="tiktok-generation-controls"
          >
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-stone-700">Format</span>
              <select
                aria-label="TikTok content type"
                value={formatPreference}
                onChange={(e) => setFormatPreference(e.target.value)}
                className="min-h-10 rounded-lg border border-stone-300 bg-white px-3"
              >
                <option value="ai_choose">Auto</option>
                {formats.map((format) => (
                  <option key={format.id} value={format.id}>
                    {format.displayName}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-stone-700">Tone</span>
              <select
                aria-label="TikTok tone"
                value={tone}
                onChange={(e) => setTone(e.target.value as TikTokTone)}
                className="min-h-10 rounded-lg border border-stone-300 bg-white px-3"
              >
                {tones.map((t) => (
                  <option key={t} value={t}>
                    {TONE_LABELS[t] ?? t}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            disabled={isBusy || selectedIds.length === 0}
            onClick={() => void handleGenerate()}
            title="Let AI create a TikTok concept and slide content from the selected products."
            className={primaryBtnClass()}
            data-testid="tiktok-generate-ai"
          >
            {busy === "generate" ? "Generating with AI..." : "Generate with AI"}
          </button>

          <p className="text-xs text-stone-500">
            Only Generate / Regenerate with AI call the AI. Editing, Save,
            Update Preview, and Download do not.
          </p>
        </div>

        {/* Edit + Preview */}
        <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
            2. Edit & preview
          </h3>

          {!active ? (
            <p className="text-sm text-stone-500" data-testid="tiktok-empty-editor">
              Your TikTok concept will appear here after you generate one with
              AI.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm text-stone-700">
                <span>
                  Format:{" "}
                  <span className="font-semibold">
                    {formatLabel(formats, active.format)}
                  </span>
                </span>
                <span aria-hidden>·</span>
                <span>
                  Status:{" "}
                  <span className="font-semibold capitalize" data-testid="tiktok-active-status">
                    {active.status}
                  </span>
                </span>
                <button
                  type="button"
                  className="text-xs font-semibold text-stone-500 underline"
                  onClick={() => setShowStatusHelp((v) => !v)}
                  aria-expanded={showStatusHelp}
                >
                  What do statuses mean?
                </button>
              </div>

              {showStatusHelp ? (
                <ul
                  className="space-y-1 rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600"
                  data-testid="tiktok-status-help"
                >
                  {(Object.keys(STATUS_HELP) as TikTokContentStatus[]).map(
                    (key) => (
                      <li key={key}>
                        <span className="font-semibold capitalize">{key}</span>
                        {" — "}
                        {STATUS_HELP[key]}
                      </li>
                    ),
                  )}
                </ul>
              ) : null}

              {/* Content section */}
              <div className="space-y-3" data-testid="tiktok-content-section">
                <h4 className="text-sm font-semibold text-stone-800">Content</h4>

                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-stone-700">Hook</span>
                  <FieldHint>The attention-grabbing opening of the post.</FieldHint>
                  <textarea
                    aria-label="Edit TikTok hook"
                    value={hook}
                    onChange={(e) => setHook(e.target.value)}
                    rows={2}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-2 shadow-sm"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-stone-700">Description</span>
                  <FieldHint>
                    The overall idea or description for this TikTok.
                  </FieldHint>
                  <textarea
                    aria-label="Edit TikTok description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-2 shadow-sm"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-stone-700">CTA</span>
                  <FieldHint>
                    What you want viewers to do, such as comment, choose, or
                    interact.
                  </FieldHint>
                  <textarea
                    aria-label="Edit TikTok CTA"
                    value={cta}
                    onChange={(e) => setCta(e.target.value)}
                    rows={2}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-2 shadow-sm"
                  />
                </label>
              </div>

              {/* Slides section */}
              <div className="space-y-3 border-t border-stone-100 pt-4" data-testid="tiktok-slides-section">
                <h4 className="text-sm font-semibold text-stone-800">
                  Slides · {slideIndex + 1} / {slides.length}
                </h4>

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                  {slide?.imageUrl ? (
                    <img
                      src={slide.imageUrl}
                      alt={`Slide ${slideIndex + 1} preview`}
                      className="mx-auto max-h-[420px] w-auto rounded-xl border border-stone-200 bg-white object-contain"
                      data-testid="tiktok-slide-preview"
                    />
                  ) : (
                    <div
                      className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl bg-stone-100 px-4 text-center text-sm text-stone-600"
                      data-testid="tiktok-preview-missing"
                    >
                      <p>Preview not generated yet.</p>
                      <p className="text-xs text-stone-500">
                        Update the preview to create the final TikTok images.
                      </p>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdatePreview()}
                        title="Updates the final images using your current text, product images, and branding."
                        className={primaryBtnClass()}
                      >
                        {busy === "preview"
                          ? "Updating preview..."
                          : "Update Preview"}
                      </button>
                    </div>
                  )}
                </div>

                {slide ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="font-medium text-stone-700">
                        Slide Headline
                      </span>
                      <FieldHint>
                        The large text displayed on this slide.
                      </FieldHint>
                      <input
                        aria-label="Edit slide headline"
                        value={slide.headline}
                        onChange={(e) =>
                          updateSlideField(slideIndex, "headline", e.target.value)
                        }
                        className="rounded-lg border border-stone-300 bg-white px-3 py-2 shadow-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="font-medium text-stone-700">
                        Marketing Title
                      </span>
                      <FieldHint>
                        The short product title displayed with the product.
                      </FieldHint>
                      <input
                        aria-label="Edit marketing title"
                        value={slide.subheadline}
                        onChange={(e) =>
                          updateSlideField(
                            slideIndex,
                            "subheadline",
                            e.target.value,
                          )
                        }
                        className="rounded-lg border border-stone-300 bg-white px-3 py-2 shadow-sm"
                      />
                    </label>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={slideIndex <= 0}
                    onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                    className={secondaryBtnClass()}
                  >
                    Previous slide
                  </button>
                  <button
                    type="button"
                    disabled={slideIndex >= slides.length - 1}
                    onClick={() =>
                      setSlideIndex((i) => Math.min(slides.length - 1, i + 1))
                    }
                    className={secondaryBtnClass()}
                  >
                    Next slide
                  </button>
                </div>
              </div>

              {/* Actions with hierarchy */}
              <div
                className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4"
                data-testid="tiktok-editor-actions"
              >
                {hasPreview ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDownloadZip(active.id)}
                    title="Download the finished PNG images for manual TikTok upload."
                    className={primaryBtnClass()}
                  >
                    {busy === "zip" ? "Creating ZIP..." : "Download ZIP"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleUpdatePreview()}
                    title="Updates the final images using your current text, product images, and branding."
                    className={primaryBtnClass()}
                    data-testid="tiktok-update-preview"
                  >
                    {busy === "preview"
                      ? "Updating preview..."
                      : "Update Preview"}
                  </button>
                )}

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void handleSave(
                      active.status === "draft" ? "ready" : undefined,
                    )
                  }
                  title="Save this TikTok content/project to the library."
                  className={secondaryBtnClass()}
                  data-testid="tiktok-save"
                >
                  {busy === "save"
                    ? "Saving..."
                    : hasPreview
                      ? "Save Changes"
                      : "Save"}
                </button>

                {hasPreview ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleUpdatePreview()}
                    title="Updates the final images using your current text, product images, and branding."
                    className={secondaryBtnClass()}
                    data-testid="tiktok-update-preview"
                  >
                    {busy === "preview"
                      ? "Updating preview..."
                      : "Update Preview"}
                  </button>
                ) : null}

                {confirmRegenerateId === active.id ? (
                  <div
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950"
                    data-testid="tiktok-regenerate-confirm"
                    role="alertdialog"
                    aria-label="Confirm regenerate with AI"
                  >
                    <span>
                      You have manually edited this content. Regenerating with
                      AI may replace those edits. Continue?
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmRegenerateId(null)}
                      className={secondaryBtnClass()}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runRegenerate(active.id)}
                      className="rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Regenerate
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => requestRegenerate()}
                    title="Ask AI to create a new concept. Your current generated content may be replaced."
                    className={secondaryBtnClass()}
                    data-testid="tiktok-regenerate-ai"
                  >
                    Regenerate with AI
                  </button>
                )}

                {active.status === "exported" ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleStatus(active.id, "posted")}
                    title="Mark that you manually uploaded this to TikTok."
                    className={secondaryBtnClass()}
                  >
                    Mark as Posted
                  </button>
                ) : null}
                {active.status === "posted" ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleStatus(active.id, "exported")}
                    className={secondaryBtnClass()}
                  >
                    Mark as Unposted
                  </button>
                ) : null}
              </div>

              <p className="text-xs text-stone-500">
                <strong>Save</strong> keeps the project in your library.{" "}
                <strong>Update Preview</strong> rebuilds PNG images from your
                edits (not AI). <strong>Download ZIP</strong> exports those
                images for TikTok.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Library */}
      <div
        className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
        data-testid="tiktok-library"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
              TikTok Content Library
            </h3>
            <p className="text-xs text-stone-500">
              Archive hides this content from your active library without
              deleting it. Use the Archived filter to view it again.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3" data-testid="tiktok-library-filters">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-stone-600">Status</span>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as TikTokContentStatus | "all")
              }
              className="min-h-9 rounded-lg border border-stone-300 bg-white px-2"
            >
              {STATUS_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-stone-600">Format</span>
            <select
              aria-label="Filter by format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              className="min-h-9 rounded-lg border border-stone-300 bg-white px-2"
            >
              <option value="all">All</option>
              {formats.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs">
            <span className="font-medium text-stone-600">Search</span>
            <input
              aria-label="Search TikTok content"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Hook or product name"
              className="min-h-9 rounded-lg border border-stone-300 px-2"
            />
          </label>
        </div>

        {filteredLibrary.length === 0 ? (
          <p className="text-sm text-stone-500" data-testid="tiktok-empty-library">
            {library.length === 0
              ? "No TikTok content yet. Select products and generate your first post."
              : "No content matches these filters."}
          </p>
        ) : (
          <ul className="space-y-3">
            {filteredLibrary.map((item) => {
              const thumb = previewUrl(item);
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-stone-100 bg-stone-50 px-3 py-3"
                  data-testid={`tiktok-library-${item.id}`}
                >
                  <div className="flex min-w-0 flex-1 gap-3">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt=""
                        className="h-20 w-14 shrink-0 rounded-md border border-stone-200 bg-white object-contain"
                      />
                    ) : (
                      <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded-md bg-stone-200 text-[10px] text-stone-500">
                        No preview
                      </div>
                    )}
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold text-stone-900">
                        {formatLabel(formats, item.format)}
                      </p>
                      <p className="truncate text-stone-800">{item.hook}</p>
                      <p className="text-xs text-stone-600">
                        {item.slides.length} slides · {productNames(item)}
                      </p>
                      <p className="text-xs text-stone-500">
                        Created {new Date(item.createdAt).toLocaleDateString()} ·{" "}
                        <span className="capitalize">{item.status}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => syncEditor(item)}
                      className={secondaryBtnClass()}
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => syncEditor(item)}
                      className={secondaryBtnClass()}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDownloadZip(item.id)}
                      className={secondaryBtnClass()}
                    >
                      Download ZIP
                    </button>
                    {item.status === "exported" ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatus(item.id, "posted")}
                        className={secondaryBtnClass()}
                      >
                        Mark as Posted
                      </button>
                    ) : null}

                    <div className="relative">
                      <button
                        type="button"
                        aria-label={`More actions for ${item.hook || item.id}`}
                        aria-expanded={menuOpenId === item.id}
                        onClick={() =>
                          setMenuOpenId((cur) =>
                            cur === item.id ? null : item.id,
                          )
                        }
                        className={secondaryBtnClass()}
                      >
                        More
                      </button>
                      {menuOpenId === item.id ? (
                        <div
                          className="absolute right-0 z-10 mt-1 min-w-[180px] rounded-lg border border-stone-200 bg-white p-1 shadow-lg"
                          role="menu"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            disabled={isBusy}
                            title="Ask AI to create a new concept. Your current generated content may be replaced."
                            onClick={() => requestRegenerate(item.id)}
                            className="block w-full rounded-md px-3 py-2 text-left text-xs font-semibold hover:bg-stone-50 disabled:opacity-50"
                          >
                            Regenerate with AI
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={isBusy}
                            title="Updates the final images using your current text, product images, and branding."
                            onClick={() => {
                              void (async () => {
                                setBusy("preview");
                                setError(null);
                                try {
                                  syncEditor(item);
                                  const content = await renderTikTokContent(
                                    item.id,
                                  );
                                  syncEditor(content);
                                  upsertLibrary(content);
                                } catch (err) {
                                  setError(
                                    err instanceof TikTokApiError
                                      ? err.message
                                      : "Unable to update preview.",
                                  );
                                } finally {
                                  setBusy(null);
                                  setMenuOpenId(null);
                                }
                              })();
                            }}
                            className="block w-full rounded-md px-3 py-2 text-left text-xs font-semibold hover:bg-stone-50 disabled:opacity-50"
                          >
                            Update Preview
                          </button>
                          {item.status !== "archived" ? (
                            confirmArchiveId === item.id ? (
                              <button
                                type="button"
                                role="menuitem"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleStatus(item.id, "archived")
                                }
                                className="block w-full rounded-md px-3 py-2 text-left text-xs font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50"
                                data-testid={`tiktok-confirm-archive-${item.id}`}
                                title="Archive hides this content from your active library without deleting it."
                              >
                                Confirm Archive
                              </button>
                            ) : (
                              <button
                                type="button"
                                role="menuitem"
                                disabled={isBusy}
                                onClick={() => setConfirmArchiveId(item.id)}
                                title="Archive hides this content from your active library without deleting it."
                                className="block w-full rounded-md px-3 py-2 text-left text-xs font-semibold hover:bg-stone-50 disabled:opacity-50"
                              >
                                Archive
                              </button>
                            )
                          ) : null}
                          {confirmDeleteId === item.id ? (
                            <button
                              type="button"
                              role="menuitem"
                              disabled={isBusy}
                              onClick={() => void handleDelete(item.id)}
                              className="block w-full rounded-md px-3 py-2 text-left text-xs font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50"
                              data-testid={`tiktok-confirm-delete-${item.id}`}
                            >
                              Confirm Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              role="menuitem"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="block w-full rounded-md px-3 py-2 text-left text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      </>
      ) : null}
    </section>
  );
}
