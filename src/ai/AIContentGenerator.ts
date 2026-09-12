import type {
  ContentGenerationResult,
  GenerateContentInput,
} from "./contentSchema.js";

/**
 * Provider-agnostic social content generator.
 * Swap GeminiContentGenerator later without changing callers.
 */
export interface AIContentGenerator {
  generateContent(
    product: GenerateContentInput,
  ): Promise<ContentGenerationResult>;
}
