import { useEffect, useMemo, useState } from "react";
import type {
  CategoryConfig,
  PricingSettings,
  SocialContentSettings,
} from "../types/product";
import {
  addCategory,
  deleteCategory,
  saveCategories,
  updateCategory,
  updatePricingSettings,
  updateSocialContentSettings,
} from "../services/settingsApi";
import {
  fetchInstagramStatus,
  type InstagramStatusResponse,
} from "../services/instagramPublishApi";
import { updateTikTokBrandSettings } from "../services/tiktokApi";
import type { TikTokBrandSettings } from "../types/tiktok";

const DEFAULT_BRAND: TikTokBrandSettings = {
  brandName: "Lee Eva's",
  watermarkEnabled: true,
  logoUrl: null,
  primaryColor: "#1c1917",
  secondaryColor: "#fafaf9",
  fontFamily: "Georgia, 'Times New Roman', serif",
};

type SettingsPageProps = {
  pricing: PricingSettings;
  categories: CategoryConfig[];
  social: SocialContentSettings;
  assignedCategoryIds: string[];
  onSettingsChange: (next: {
    pricing: PricingSettings;
    categories: CategoryConfig[];
    social: SocialContentSettings;
  }) => void;
  onBack: () => void;
};

export function SettingsPage({
  pricing,
  categories,
  social,
  assignedCategoryIds,
  onSettingsChange,
  onBack,
}: SettingsPageProps) {
  const [multiplier, setMultiplier] = useState(String(pricing.shipmentMultiplier));
  const [newName, setNewName] = useState("");
  const [newFee, setNewFee] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editFee, setEditFee] = useState("");
  const [socialDraft, setSocialDraft] = useState<SocialContentSettings>(social);
  const [instagramStatus, setInstagramStatus] =
    useState<InstagramStatusResponse | null>(null);
  const [tiktokBrand, setTiktokBrand] =
    useState<TikTokBrandSettings>(DEFAULT_BRAND);

  useEffect(() => {
    let cancelled = false;
    void fetchInstagramStatus().then((status) => {
      if (!cancelled) {
        setInstagramStatus(status);
      }
    });
    void fetch("/api/settings")
      .then((r) => r.json())
      .then((data: { tiktokBrand?: TikTokBrandSettings }) => {
        if (!cancelled && data.tiktokBrand) {
          setTiktokBrand({ ...DEFAULT_BRAND, ...data.tiktokBrand });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const assignedSet = useMemo(
    () => new Set(assignedCategoryIds),
    [assignedCategoryIds],
  );

  async function handleSaveMultiplier() {
    setSaving(true);
    setError(null);
    try {
      const value = Number(multiplier);
      const next = await updatePricingSettings(value);
      onSettingsChange({ pricing: next, categories, social });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save multiplier");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSocial() {
    setSaving(true);
    setError(null);
    try {
      const saved = await updateSocialContentSettings(socialDraft);
      setSocialDraft(saved);
      onSettingsChange({ pricing, categories, social: saved });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save social settings",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAdd() {
    setSaving(true);
    setError(null);
    try {
      const created = await addCategory({
        name: newName,
        fee: Number(newFee) || 0,
        enabled: true,
      });
      onSettingsChange({
        pricing,
        categories: [...categories, created],
        social,
      });
      setNewName("");
      setNewFee("0");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add category");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(category: CategoryConfig) {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateCategory(category.id, {
        enabled: !category.enabled,
      });
      onSettingsChange({
        pricing,
        categories: categories.map((c) =>
          c.id === updated.id ? updated : c,
        ),
        social,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update category");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdit(id: string) {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateCategory(id, {
        name: editName,
        fee: Number(editFee) || 0,
      });
      onSettingsChange({
        pricing,
        categories: categories.map((c) =>
          c.id === updated.id ? updated : c,
        ),
        social,
      });
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to edit category");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setSaving(true);
    setError(null);
    try {
      const next = await deleteCategory(id, assignedCategoryIds);
      onSettingsChange({ pricing, categories: next, social });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete category");
    } finally {
      setSaving(false);
    }
  }

  async function handleReplaceFees(nextCategories: CategoryConfig[]) {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveCategories(nextCategories);
      onSettingsChange({ pricing, categories: saved, social });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save categories");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-8 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-stone-900">Settings</h2>
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-semibold text-stone-700"
        >
          Back to review
        </button>
      </div>

      {error ? (
        <p className="text-sm font-medium text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      <div className="space-y-3">
        <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
          Pricing
        </h3>
        <label className="flex flex-col gap-1 text-sm sm:max-w-xs">
          <span className="font-medium text-stone-700">Shipment multiplier</span>
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              step="1"
              value={multiplier}
              onChange={(e) => setMultiplier(e.target.value)}
              className="min-h-10 flex-1 rounded-lg border border-stone-300 px-3"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveMultiplier()}
              className="rounded-lg bg-stone-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </label>
        <p className="text-xs text-stone-500">
          Landed cost = (SHEIN sale price × multiplier) + category fee. Default
          130.
        </p>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
          Social / Telegram Content
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["telegramUsername", "Telegram Username"],
              ["phone1", "Phone Number 1"],
              ["phone2", "Phone Number 2"],
              ["availableOnHandText", "Available-on-hand text"],
              ["saleText", "Sale text"],
              ["qualityText", "Quality text"],
              ["closingText", "Closing text"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="font-medium text-stone-700">{label}</span>
              <input
                value={socialDraft[key]}
                onChange={(e) =>
                  setSocialDraft((current) => ({
                    ...current,
                    [key]: e.target.value,
                  }))
                }
                className="min-h-10 rounded-lg border border-stone-300 px-3"
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveSocial()}
          className="rounded-lg bg-stone-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          Save social settings
        </button>
        <p className="text-xs text-stone-500">
          Contact lines and branding templates are controlled by the app — AI
          only writes the marketing description.
        </p>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
          Instagram
        </h3>
        <p className="text-sm text-stone-700">
          Status:{" "}
          <span className="font-semibold">
            {instagramStatus?.configured ? "Connected" : "Not connected"}
          </span>
        </p>
        <p className="text-sm text-stone-700">
          Business Account ID:{" "}
          <span className="font-mono">
            {instagramStatus?.businessAccountIdHint ?? "—"}
          </span>
        </p>
        <p className="text-xs text-stone-500">
          Instagram credentials are controlled by the server environment
          (`INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_BUSINESS_ACCOUNT_ID`). The access
          token is never shown in the browser.
        </p>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
          TikTok Branding
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            <span className="font-medium text-stone-700">Brand name</span>
            <input
              value={tiktokBrand.brandName}
              onChange={(e) =>
                setTiktokBrand((current) => ({
                  ...current,
                  brandName: e.target.value,
                }))
              }
              className="min-h-10 rounded-lg border border-stone-300 px-3"
            />
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={tiktokBrand.watermarkEnabled !== false}
              onChange={(e) =>
                setTiktokBrand((current) => ({
                  ...current,
                  watermarkEnabled: e.target.checked,
                }))
              }
              className="size-4"
            />
            <span className="font-medium text-stone-700">
              Watermark {tiktokBrand.watermarkEnabled !== false ? "ON" : "OFF"}
            </span>
          </label>
          {(
            [
              ["primaryColor", "Primary color"],
              ["secondaryColor", "Secondary color"],
              ["fontFamily", "Font family"],
              ["logoUrl", "Logo URL (optional)"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="font-medium text-stone-700">{label}</span>
              <input
                value={tiktokBrand[key] ?? ""}
                onChange={(e) =>
                  setTiktokBrand((current) => ({
                    ...current,
                    [key]:
                      e.target.value || (key === "logoUrl" ? null : e.target.value),
                  }))
                }
                className="min-h-10 rounded-lg border border-stone-300 px-3"
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            void (async () => {
              setSaving(true);
              setError(null);
              try {
                const saved = await updateTikTokBrandSettings(tiktokBrand);
                setTiktokBrand(saved);
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : "Unable to save TikTok branding.",
                );
              } finally {
                setSaving(false);
              }
            })();
          }}
          className="rounded-lg bg-stone-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          Save TikTok branding
        </button>
        <p className="text-xs text-stone-500">
          Used by the TikTok Content Studio visual renderer only — does not
          change Telegram SocialPostBuilder.
        </p>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
          Categories
        </h3>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-stone-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Category</th>
                <th className="py-2 pr-3 font-medium">Fee</th>
                <th className="py-2 pr-3 font-medium">Enabled</th>
                <th className="py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category.id} className="border-b border-stone-100">
                  <td className="py-2 pr-3">
                    {editingId === category.id ? (
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="min-h-9 w-full rounded border border-stone-300 px-2"
                      />
                    ) : (
                      <span className="font-medium text-stone-900">
                        {category.name}
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {editingId === category.id ? (
                      <input
                        type="number"
                        min={0}
                        value={editFee}
                        onChange={(e) => setEditFee(e.target.value)}
                        className="min-h-9 w-24 rounded border border-stone-300 px-2"
                      />
                    ) : (
                      category.fee
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      type="checkbox"
                      checked={category.enabled}
                      disabled={saving}
                      onChange={() => void handleToggleEnabled(category)}
                      aria-label={`Enable ${category.name}`}
                    />
                  </td>
                  <td className="py-2">
                    <div className="flex flex-wrap gap-2">
                      {editingId === category.id ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveEdit(category.id)}
                          className="text-xs font-semibold text-emerald-700"
                        >
                          Save
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(category.id);
                            setEditName(category.name);
                            setEditFee(String(category.fee));
                          }}
                          className="text-xs font-semibold text-stone-700"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving || assignedSet.has(category.id)}
                        title={
                          assignedSet.has(category.id)
                            ? "Assigned to products — cannot delete"
                            : "Delete category"
                        }
                        onClick={() => void handleDelete(category.id)}
                        className="text-xs font-semibold text-red-600 disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-end gap-2 border-t border-stone-100 pt-4">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-stone-700">Name</span>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="min-h-10 rounded-lg border border-stone-300 px-3"
              placeholder="Blazer"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-stone-700">Fee</span>
            <input
              type="number"
              min={0}
              value={newFee}
              onChange={(e) => setNewFee(e.target.value)}
              className="min-h-10 w-28 rounded-lg border border-stone-300 px-3"
            />
          </label>
          <button
            type="button"
            disabled={saving || !newName.trim()}
            onClick={() => void handleAdd()}
            className="rounded-lg bg-stone-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            + Add Category
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleReplaceFees(categories)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 disabled:opacity-50"
          >
            Save all
          </button>
        </div>
      </div>
    </section>
  );
}
