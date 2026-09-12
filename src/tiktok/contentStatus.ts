import type { TikTokContentStatus } from "./types.js";

export const TIKTOK_CONTENT_STATUSES = [
  "draft",
  "ready",
  "exported",
  "posted",
  "archived",
] as const satisfies readonly TikTokContentStatus[];

/** Valid directed transitions for TikTok content library. */
export const TIKTOK_STATUS_TRANSITIONS: Record<
  TikTokContentStatus,
  readonly TikTokContentStatus[]
> = {
  draft: ["ready", "archived"],
  ready: ["exported", "archived", "draft"],
  exported: ["posted", "archived", "ready"],
  posted: ["exported", "archived"],
  archived: ["draft"],
};

export function isTikTokContentStatus(
  value: unknown,
): value is TikTokContentStatus {
  return (
    typeof value === "string" &&
    (TIKTOK_CONTENT_STATUSES as readonly string[]).includes(value)
  );
}

export function canTransitionTikTokStatus(
  from: TikTokContentStatus,
  to: TikTokContentStatus,
): boolean {
  if (from === to) {
    return true;
  }
  return TIKTOK_STATUS_TRANSITIONS[from].includes(to);
}

export class TikTokStatusError extends Error {
  readonly code = "invalid_status_transition" as const;
  constructor(
    readonly from: TikTokContentStatus,
    readonly to: TikTokContentStatus,
  ) {
    super(`Cannot change TikTok content status from "${from}" to "${to}".`);
    this.name = "TikTokStatusError";
  }
}

export type StatusTransitionPatch = {
  status: TikTokContentStatus;
  exportedAt?: string | null;
  postedAt?: string | null;
};

/**
 * Build a patch for a status change, including timestamps.
 * Same-status is a no-op patch (status only).
 */
export function buildStatusTransitionPatch(
  from: TikTokContentStatus,
  to: TikTokContentStatus,
  now = new Date().toISOString(),
): StatusTransitionPatch {
  if (!canTransitionTikTokStatus(from, to)) {
    throw new TikTokStatusError(from, to);
  }
  const patch: StatusTransitionPatch = { status: to };
  if (to === "exported" && from !== "exported") {
    patch.exportedAt = now;
  }
  if (to === "posted" && from !== "posted") {
    patch.postedAt = now;
  }
  if (to !== "posted" && from === "posted") {
    // Mark as Unposted — clear postedAt
    patch.postedAt = null;
  }
  return patch;
}

/**
 * After a successful ZIP export, advance status to exported.
 * Steps draft → ready → exported when needed.
 * Does not change posted/archived items.
 */
export function patchesForSuccessfulExport(
  status: TikTokContentStatus,
  now = new Date().toISOString(),
): StatusTransitionPatch[] {
  if (status === "posted" || status === "archived") {
    return [];
  }
  if (status === "exported") {
    return [{ status: "exported", exportedAt: now }];
  }
  if (status === "draft") {
    return [
      buildStatusTransitionPatch("draft", "ready", now),
      buildStatusTransitionPatch("ready", "exported", now),
    ];
  }
  if (status === "ready") {
    return [buildStatusTransitionPatch("ready", "exported", now)];
  }
  return [];
}
