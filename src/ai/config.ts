/**
 * Centralized AI provider + model configuration.
 * Server-side only — never expose via VITE_*.
 */

export type AiProvider = "gemini" | "ollama";

export const DEFAULT_GEMINI_MODEL = "gemini-3.6-flash";

/**
 * Recommended local model for classification + short social captions.
 * Gemma 3 4B supports vision for product images when available.
 * Install: `ollama pull gemma3:4b`
 */
export const DEFAULT_OLLAMA_MODEL = "gemma3:4b";

export const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";

/**
 * Local models (especially first load + vision) often need more than 60s.
 * Override with OLLAMA_TIMEOUT_MS (milliseconds).
 */
export const DEFAULT_OLLAMA_TIMEOUT_MS = 300_000;

export function getAiProvider(): AiProvider {
  const raw = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (raw === "ollama") {
    return "ollama";
  }
  // Default preserves pre-V0.9 Gemini behavior when unset/unknown.
  return "gemini";
}

export function getGeminiModel(): string {
  const fromEnv = process.env.GEMINI_MODEL?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_GEMINI_MODEL;
}

export function getOllamaBaseUrl(): string {
  const fromEnv = process.env.OLLAMA_BASE_URL?.trim();
  if (fromEnv && fromEnv.length > 0) {
    return fromEnv.replace(/\/+$/, "");
  }
  return DEFAULT_OLLAMA_BASE_URL;
}

export function getOllamaModel(): string {
  const fromEnv = process.env.OLLAMA_MODEL?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_OLLAMA_MODEL;
}

export function getOllamaTimeoutMs(): number {
  const raw = process.env.OLLAMA_TIMEOUT_MS?.trim();
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 10_000) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_OLLAMA_TIMEOUT_MS;
}
