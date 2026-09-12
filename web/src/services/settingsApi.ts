import type {
  CategoryConfig,
  PricingSettings,
  SocialContentSettings,
} from "../types/product";

export const DEFAULT_SOCIAL_CONTENT_SETTINGS: SocialContentSettings = {
  telegramUsername: "@jeremyorder",
  phone1: "0912106382",
  phone2: "14188966",
  availableOnHandText: "👉 Available on hand",
  saleText: "🏷 ON SALE 🔥",
  qualityText: "✨ Premium Quality",
  closingText: "✨ Unleash your inner sparkle ✨",
};

export type AppSettings = {
  pricing: PricingSettings;
  categories: CategoryConfig[];
  social: SocialContentSettings;
};

export class SettingsApiError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "SettingsApiError";
    this.code = code;
  }
}

function normalizeSocial(
  raw: Partial<SocialContentSettings> | null | undefined,
): SocialContentSettings {
  return {
    ...DEFAULT_SOCIAL_CONTENT_SETTINGS,
    ...(raw ?? {}),
  };
}

export async function fetchSettings(): Promise<AppSettings> {
  const response = await fetch("/api/settings");
  const data = (await response.json().catch(() => null)) as
    | (Partial<AppSettings> & { social?: Partial<SocialContentSettings> })
    | null;
  if (!response.ok || !data?.pricing || !Array.isArray(data.categories)) {
    throw new SettingsApiError("Unable to load settings.", "settings_failed");
  }
  return {
    pricing: data.pricing,
    categories: data.categories,
    social: normalizeSocial(data.social),
  };
}

export async function updatePricingSettings(
  shipmentMultiplier: number,
): Promise<PricingSettings> {
  const response = await fetch("/api/settings/pricing", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shipmentMultiplier }),
  });
  const data = (await response.json().catch(() => null)) as {
    pricing?: PricingSettings;
    error?: string;
  } | null;
  if (!response.ok || !data?.pricing) {
    throw new SettingsApiError(
      data?.error ?? "Unable to save pricing settings.",
      "pricing_save_failed",
    );
  }
  return data.pricing;
}

export async function updateSocialContentSettings(
  social: SocialContentSettings,
): Promise<SocialContentSettings> {
  const response = await fetch("/api/settings/social", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(social),
  });
  const data = (await response.json().catch(() => null)) as {
    social?: SocialContentSettings;
    error?: string;
  } | null;
  if (!response.ok || !data?.social) {
    throw new SettingsApiError(
      data?.error ?? "Unable to save social content settings.",
      "social_save_failed",
    );
  }
  return normalizeSocial(data.social);
}

export async function saveCategories(
  categories: CategoryConfig[],
): Promise<CategoryConfig[]> {
  const response = await fetch("/api/settings/categories", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ categories }),
  });
  const data = (await response.json().catch(() => null)) as {
    categories?: CategoryConfig[];
    error?: string;
  } | null;
  if (!response.ok || !Array.isArray(data?.categories)) {
    throw new SettingsApiError(
      data?.error ?? "Unable to save categories.",
      "categories_save_failed",
    );
  }
  return data.categories;
}

export async function addCategory(input: {
  name: string;
  fee?: number;
  enabled?: boolean;
}): Promise<CategoryConfig> {
  const response = await fetch("/api/settings/categories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await response.json().catch(() => null)) as {
    category?: CategoryConfig;
    error?: string;
  } | null;
  if (!response.ok || !data?.category) {
    throw new SettingsApiError(
      data?.error ?? "Unable to add category.",
      "category_add_failed",
    );
  }
  return data.category;
}

export async function updateCategory(
  id: string,
  patch: Partial<Pick<CategoryConfig, "name" | "fee" | "enabled">>,
): Promise<CategoryConfig> {
  const response = await fetch(`/api/settings/categories/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  const data = (await response.json().catch(() => null)) as {
    category?: CategoryConfig;
    error?: string;
  } | null;
  if (!response.ok || !data?.category) {
    throw new SettingsApiError(
      data?.error ?? "Unable to update category.",
      "category_update_failed",
    );
  }
  return data.category;
}

export async function deleteCategory(
  id: string,
  assignedCategoryIds: string[],
): Promise<CategoryConfig[]> {
  const response = await fetch(`/api/settings/categories/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assignedCategoryIds }),
  });
  const data = (await response.json().catch(() => null)) as {
    categories?: CategoryConfig[];
    error?: string;
  } | null;
  if (!response.ok || !Array.isArray(data?.categories)) {
    throw new SettingsApiError(
      data?.error ?? "Unable to delete category.",
      "category_delete_failed",
    );
  }
  return data.categories;
}
