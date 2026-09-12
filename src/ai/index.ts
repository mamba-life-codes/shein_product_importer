import type { AIClassifier } from "./AIClassifier.js";
import type { AIContentGenerator } from "./AIContentGenerator.js";
import type { AITikTokConceptGenerator } from "./AITikTokConceptGenerator.js";
import type { AITikTokPlanGenerator } from "./AITikTokPlanGenerator.js";
import { getAiProvider } from "./config.js";
import { GeminiClassifier } from "./GeminiClassifier.js";
import { GeminiContentGenerator } from "./GeminiContentGenerator.js";
import { GeminiTikTokConceptGenerator } from "./GeminiTikTokConceptGenerator.js";
import { GeminiTikTokPlanGenerator } from "./GeminiTikTokPlanGenerator.js";
import { OllamaClassifier } from "./OllamaClassifier.js";
import { OllamaContentGenerator } from "./OllamaContentGenerator.js";
import { OllamaTikTokConceptGenerator } from "./OllamaTikTokConceptGenerator.js";
import { OllamaTikTokPlanGenerator } from "./OllamaTikTokPlanGenerator.js";

export type { AIClassifier } from "./AIClassifier.js";
export type { AIContentGenerator } from "./AIContentGenerator.js";
export type { AITikTokConceptGenerator } from "./AITikTokConceptGenerator.js";
export type { AITikTokPlanGenerator } from "./AITikTokPlanGenerator.js";
export { ClassificationError } from "./ClassificationError.js";
export { ContentGenerationError } from "./ContentGenerationError.js";
export { TikTokConceptError } from "./TikTokConceptError.js";
export { GeminiClassifier } from "./GeminiClassifier.js";
export { GeminiContentGenerator } from "./GeminiContentGenerator.js";
export { GeminiTikTokConceptGenerator } from "./GeminiTikTokConceptGenerator.js";
export { GeminiTikTokPlanGenerator } from "./GeminiTikTokPlanGenerator.js";
export { OllamaClassifier } from "./OllamaClassifier.js";
export { OllamaContentGenerator } from "./OllamaContentGenerator.js";
export { OllamaTikTokConceptGenerator } from "./OllamaTikTokConceptGenerator.js";
export { OllamaTikTokPlanGenerator } from "./OllamaTikTokPlanGenerator.js";
export { CLASSIFICATION_PROMPT, buildClassificationPrompt } from "./prompt.js";
export { CONTENT_GENERATION_PROMPT } from "./contentPrompt.js";
export { buildTikTokConceptPrompt } from "./tiktokConceptPrompt.js";
export { buildTikTokPlanPrompt } from "./tiktokPlanPrompt.js";
export {
  parseAndValidatePlan,
  validatePlanProductSelection,
} from "./GeminiTikTokPlanGenerator.js";
export {
  tikTokPlanResultSchema,
  tikTokPlanResultJsonSchema,
  tikTokPlanGenerateInputSchema,
  tikTokPlanPostSchema,
  type TikTokPlanResult,
  type TikTokPlanGenerateInput,
} from "./tiktokPlanSchema.js";
export {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OLLAMA_TIMEOUT_MS,
  getAiProvider,
  getGeminiModel,
  getOllamaBaseUrl,
  getOllamaModel,
  getOllamaTimeoutMs,
  type AiProvider,
} from "./config.js";
export {
  classificationResultSchema,
  classifyProductInputSchema,
  classificationResponseJsonSchema,
  createClassificationResultSchema,
  buildClassificationResponseJsonSchema,
  type ClassificationResult,
  type ClassifyProductInput,
} from "./schemas.js";
export type { ClassifyOptions } from "./AIClassifier.js";
export {
  contentGenerationResultSchema,
  generateContentInputSchema,
  contentResponseJsonSchema,
  marketingDescriptionSchema,
  marketingDescriptionJsonSchema,
  type ContentGenerationResult,
  type GenerateContentInput,
  type MarketingDescriptionResult,
} from "./contentSchema.js";
export {
  tikTokCreativeConceptSchema,
  tikTokCreativeConceptJsonSchema,
  tikTokConceptGenerateInputSchema,
  tikTokFormatIdSchema,
  tikTokToneSchema,
  type TikTokCreativeConceptResult,
  type TikTokConceptGenerateInput,
} from "./tiktokConceptSchema.js";

/** App classifier — Gemini (default) or Ollama via AI_PROVIDER. */
export function createClassifier(): AIClassifier {
  if (getAiProvider() === "ollama") {
    return new OllamaClassifier();
  }
  return new GeminiClassifier();
}

/** Social content generator — Gemini (default) or Ollama via AI_PROVIDER. */
export function createContentGenerator(): AIContentGenerator {
  if (getAiProvider() === "ollama") {
    return new OllamaContentGenerator();
  }
  return new GeminiContentGenerator();
}

/** TikTok creative concept generator — Gemini (default) or Ollama via AI_PROVIDER. */
export function createTikTokConceptGenerator(): AITikTokConceptGenerator {
  if (getAiProvider() === "ollama") {
    return new OllamaTikTokConceptGenerator();
  }
  return new GeminiTikTokConceptGenerator();
}

/** TikTok content planner — Gemini (default) or Ollama via AI_PROVIDER. */
export function createTikTokPlanGenerator(): AITikTokPlanGenerator {
  if (getAiProvider() === "ollama") {
    return new OllamaTikTokPlanGenerator();
  }
  return new GeminiTikTokPlanGenerator();
}
