import type { PlatformConnectionStatus } from "../lib/dashboardProducts";

export async function fetchPlatformsStatus(): Promise<PlatformConnectionStatus> {
  const response = await fetch("/api/platforms/status");
  if (!response.ok) {
    throw new Error("Unable to load platform status");
  }
  const data = (await response.json()) as PlatformConnectionStatus;
  return {
    telegram: {
      configured: Boolean(data.telegram?.configured),
      status: data.telegram?.status ?? "not_connected",
    },
    instagram: {
      configured: Boolean(data.instagram?.configured),
      status: data.instagram?.status ?? "not_connected",
    },
    tiktok: {
      configured: Boolean(data.tiktok?.configured ?? true),
      status: data.tiktok?.status ?? "manual_export",
      note: data.tiktok?.note,
    },
  };
}
