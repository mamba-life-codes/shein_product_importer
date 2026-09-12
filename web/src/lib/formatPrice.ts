/** Format SHEIN dollar amounts for display. */
export function formatSheinPrice(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  return `$${value.toFixed(2).replace(/\.00$/, "")}`;
}

/** Format Ethiopian calculated price. */
export function formatEtbPrice(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  return `${value.toLocaleString("en-US")} ETB`;
}
