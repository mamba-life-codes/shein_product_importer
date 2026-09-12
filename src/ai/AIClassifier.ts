import type {
  ClassificationResult,
  ClassifyProductInput,
} from "./schemas.js";
import type { CategoryConfig } from "../settings/defaults.js";

export type ClassifyOptions = {
  /** Enabled categories Gemini may return. Required for dynamic Settings. */
  enabledCategories: CategoryConfig[];
};

/**
 * Provider-agnostic product category classifier.
 * Swap GeminiClassifier for a local implementation later without changing callers.
 */
export interface AIClassifier {
  classifyProduct(
    product: ClassifyProductInput,
    options: ClassifyOptions,
  ): Promise<ClassificationResult>;
}
