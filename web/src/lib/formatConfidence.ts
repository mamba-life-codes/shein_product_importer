/** Format confidence 0–1 as a whole percentage. */
export function formatConfidencePercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  return `${Math.round(value * 100)}%`;
}
