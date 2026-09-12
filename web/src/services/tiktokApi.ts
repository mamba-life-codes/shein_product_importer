import type {
  TikTokBrandSettings,
  TikTokContent,
  TikTokContentStatus,
  TikTokFormatConfig,
  TikTokProductUsageWarning,
  TikTokSlide,
  TikTokTone,
} from "../types/tiktok";

export class TikTokApiError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = "TikTokApiError";
    this.code = code;
  }
}

async function parseError(response: Response): Promise<TikTokApiError> {
  const data = (await response.json().catch(() => null)) as {
    error?: string;
    code?: string;
  } | null;
  return new TikTokApiError(
    data?.error?.trim() || "TikTok request failed.",
    data?.code || "request_failed",
  );
}

export async function fetchTikTokFormats(): Promise<{
  formats: TikTokFormatConfig[];
  tones: TikTokTone[];
  defaultTone: TikTokTone;
}> {
  const response = await fetch("/api/tiktok/formats");
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    formats?: TikTokFormatConfig[];
    tones?: TikTokTone[];
    defaultTone?: TikTokTone;
  };
  return {
    formats: data.formats ?? [],
    tones: data.tones ?? ["elegant", "casual", "trendy", "bold", "minimal"],
    defaultTone: data.defaultTone ?? "trendy",
  };
}

export async function fetchTikTokContents(): Promise<TikTokContent[]> {
  const response = await fetch("/api/tiktok/content");
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as { contents?: TikTokContent[] };
  return data.contents ?? [];
}

export async function fetchTikTokUsageWarnings(
  productIds: string[],
): Promise<TikTokProductUsageWarning[]> {
  if (productIds.length === 0) {
    return [];
  }
  const response = await fetch(
    `/api/tiktok/content/usage?productIds=${encodeURIComponent(productIds.join(","))}`,
  );
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    warnings?: TikTokProductUsageWarning[];
  };
  return data.warnings ?? [];
}

export async function generateTikTokContent(input: {
  productIds: string[];
  formatPreference: string;
  tone?: TikTokTone;
}): Promise<{ content: TikTokContent; usageWarnings: TikTokProductUsageWarning[] }> {
  const response = await fetch("/api/tiktok/content/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    content?: TikTokContent;
    usageWarnings?: TikTokProductUsageWarning[];
  };
  if (!data.content) {
    throw new TikTokApiError("Malformed generate response", "malformed_response");
  }
  return {
    content: data.content,
    usageWarnings: data.usageWarnings ?? [],
  };
}

export async function saveTikTokContent(input: {
  id: string;
  hook?: string;
  description?: string;
  cta?: string;
  status?: TikTokContentStatus;
  slides?: TikTokSlide[];
}): Promise<TikTokContent> {
  const response = await fetch(`/api/tiktok/content/${encodeURIComponent(input.id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as { content?: TikTokContent };
  if (!data.content) {
    throw new TikTokApiError("Malformed save response", "malformed_response");
  }
  return data.content;
}

export async function renderTikTokContent(id: string): Promise<TikTokContent> {
  const response = await fetch("/api/tiktok/content/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as { content?: TikTokContent };
  if (!data.content) {
    throw new TikTokApiError("Malformed render response", "malformed_response");
  }
  return data.content;
}

export async function regenerateTikTokContent(input: {
  id: string;
  formatPreference: string;
  tone?: TikTokTone;
}): Promise<TikTokContent> {
  const response = await fetch(`/api/tiktok/content/${encodeURIComponent(input.id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      regenerate: true,
      formatPreference: input.formatPreference,
      tone: input.tone,
    }),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as { content?: TikTokContent };
  if (!data.content) {
    throw new TikTokApiError("Malformed regenerate response", "malformed_response");
  }
  return data.content;
}

export async function deleteTikTokContent(id: string): Promise<void> {
  const response = await fetch(`/api/tiktok/content/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw await parseError(response);
  }
}

export async function updateTikTokBrandSettings(
  brand: Partial<TikTokBrandSettings>,
): Promise<TikTokBrandSettings> {
  const response = await fetch("/api/settings/tiktok-brand", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(brand),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as { tiktokBrand?: TikTokBrandSettings };
  if (!data.tiktokBrand) {
    throw new TikTokApiError("Malformed brand response", "malformed_response");
  }
  return data.tiktokBrand;
}

export function tikTokExportUrl(id: string): string {
  return `/api/tiktok/content/${encodeURIComponent(id)}/export.zip`;
}

export async function downloadTikTokZip(id: string): Promise<void> {
  const response = await fetch(tikTokExportUrl(id));
  if (!response.ok) {
    throw await parseError(response);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `tiktok-${id.slice(0, 8)}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function fetchTikTokPlans(): Promise<{
  plans: import("../types/tiktokPlan").TikTokContentPlan[];
  aiProvider: string;
}> {
  const response = await fetch("/api/tiktok/plans");
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    plans?: import("../types/tiktokPlan").TikTokContentPlan[];
    aiProvider?: string;
  };
  return {
    plans: data.plans ?? [],
    aiProvider: data.aiProvider ?? "gemini",
  };
}

export async function fetchTikTokPlan(id: string): Promise<{
  plan: import("../types/tiktokPlan").TikTokContentPlan;
  aiProvider: string;
}> {
  const response = await fetch(`/api/tiktok/plans/${encodeURIComponent(id)}`);
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    plan?: import("../types/tiktokPlan").TikTokContentPlan;
    aiProvider?: string;
  };
  if (!data.plan) {
    throw new TikTokApiError("Malformed plan response", "malformed_response");
  }
  return {
    plan: data.plan,
    aiProvider: data.aiProvider ?? "gemini",
  };
}

export async function createTikTokPlan(input: {
  productIds: string[];
  requestedPostCount: number;
}): Promise<{
  plan: import("../types/tiktokPlan").TikTokContentPlan;
  productLabels: Record<string, string>;
  aiProvider: string;
}> {
  const response = await fetch("/api/tiktok/plans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    plan?: import("../types/tiktokPlan").TikTokContentPlan;
    productLabels?: Record<string, string>;
    aiProvider?: string;
  };
  if (!data.plan) {
    throw new TikTokApiError("Malformed plan response", "malformed_response");
  }
  return {
    plan: data.plan,
    productLabels: data.productLabels ?? {},
    aiProvider: data.aiProvider ?? "gemini",
  };
}

export async function updateTikTokPlan(
  id: string,
  patch: {
    status?: string;
    posts?: import("../types/tiktokPlan").TikTokPlanItem[];
  },
): Promise<import("../types/tiktokPlan").TikTokContentPlan> {
  const response = await fetch(`/api/tiktok/plans/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    plan?: import("../types/tiktokPlan").TikTokContentPlan;
  };
  if (!data.plan) {
    throw new TikTokApiError("Malformed plan response", "malformed_response");
  }
  return data.plan;
}

export async function deleteTikTokPlan(id: string): Promise<void> {
  const response = await fetch(`/api/tiktok/plans/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw await parseError(response);
  }
}

export async function generateTikTokPlanItem(input: {
  planId: string;
  itemId: string;
  tone?: TikTokTone;
}): Promise<{
  plan: import("../types/tiktokPlan").TikTokContentPlan;
  content: TikTokContent;
}> {
  const response = await fetch(
    `/api/tiktok/plans/${encodeURIComponent(input.planId)}/items/${encodeURIComponent(input.itemId)}/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tone: input.tone }),
    },
  );
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    plan?: import("../types/tiktokPlan").TikTokContentPlan;
    content?: TikTokContent;
  };
  if (!data.plan || !data.content) {
    throw new TikTokApiError("Malformed generate response", "malformed_response");
  }
  return { plan: data.plan, content: data.content };
}

export async function generateAllTikTokPlanItems(input: {
  planId: string;
  itemIds?: string[];
  tone?: TikTokTone;
}): Promise<{
  plan: import("../types/tiktokPlan").TikTokContentPlan;
  results: Array<{ itemId: string; ok: boolean; contentId?: string; error?: string }>;
}> {
  const response = await fetch(
    `/api/tiktok/plans/${encodeURIComponent(input.planId)}/generate-all`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemIds: input.itemIds, tone: input.tone }),
    },
  );
  if (!response.ok) {
    throw await parseError(response);
  }
  const data = (await response.json()) as {
    plan?: import("../types/tiktokPlan").TikTokContentPlan;
    results?: Array<{
      itemId: string;
      ok: boolean;
      contentId?: string;
      error?: string;
    }>;
  };
  if (!data.plan) {
    throw new TikTokApiError("Malformed generate-all response", "malformed_response");
  }
  return { plan: data.plan, results: data.results ?? [] };
}
