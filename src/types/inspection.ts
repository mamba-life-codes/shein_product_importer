/** Status of a single public-URL inspection attempt. */
export type InspectionStatus =
  | "ok"
  | "blocked"
  | "error"
  | "invalid_url"
  | "timeout";

/** Where a signal was observed in the page. */
export type IndicatorSource =
  | "visible_html"
  | "json_ld"
  | "script_tag"
  | "embedded_json"
  | "meta_tag"
  | "url"
  | "page_title";

export interface IndicatorFinding {
  source: IndicatorSource;
  /** Short human-readable label for what was found. */
  label: string;
  /** Raw snippet or value (truncated when large). */
  value: string;
}

export interface ScriptSummary {
  type: string | null;
  src: string | null;
  /** First characters of inline script content, if any. */
  preview: string | null;
  length: number;
}

export interface EmbeddedJsonSummary {
  source: IndicatorSource;
  /** How the JSON was located (e.g. application/ld+json, window.__INITIAL_STATE__). */
  kind: string;
  /** Top-level keys when the value is a plain object. */
  topLevelKeys: string[];
  /** Truncated JSON preview. */
  preview: string;
}

export interface InspectionResult {
  inputUrl: string;
  finalUrl: string;
  title: string;
  status: InspectionStatus;
  /** Optional notes (block reason, navigation errors, etc.). */
  notes: string[];
  productIndicators: IndicatorFinding[];
  imageIndicators: IndicatorFinding[];
  priceIndicators: IndicatorFinding[];
  sizeIndicators: IndicatorFinding[];
  scriptsFound: ScriptSummary[];
  embeddedJsonFound: EmbeddedJsonSummary[];
  inspectedAt: string;
}

/** Placeholder product shape for later sprints — not populated by the inspector. */
export interface ProductDraft {
  sourceUrl: string;
  sourceProductId: string | null;
  name: string | null;
  price: string | null;
  currency: string | null;
  sizes: string[];
  imageUrls: string[];
}
