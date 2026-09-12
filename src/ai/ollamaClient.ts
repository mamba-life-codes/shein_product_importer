/**
 * Shared Ollama HTTP helpers (server-side only).
 * Uses /api/chat with structured JSON format — no frontend access.
 */

export type OllamaChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
  /** Raw base64 image payloads (no data: URL prefix). Vision models only. */
  images?: string[];
};

export type OllamaFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export type OllamaChatOptions = {
  baseUrl: string;
  model: string;
  messages: OllamaChatMessage[];
  /** Ollama structured output: "json" or a JSON Schema object. */
  format?: "json" | Record<string, unknown>;
  temperature?: number;
  timeoutMs?: number;
  fetchImpl?: OllamaFetch;
};

export class OllamaHttpError extends Error {
  readonly code:
    | "provider_unavailable"
    | "timeout"
    | "model_unavailable"
    | "provider_error"
    | "empty_response";

  constructor(
    code: OllamaHttpError["code"],
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "OllamaHttpError";
    this.code = code;
  }
}

/**
 * Call Ollama /api/chat and return the assistant message content.
 */
export async function ollamaChat(options: OllamaChatOptions): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 300_000;
  const url = `${options.baseUrl.replace(/\/+$/, "")}/api/chat`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: options.model,
        stream: false,
        format: options.format ?? "json",
        options: {
          temperature: options.temperature ?? 0,
        },
        messages: options.messages,
      }),
    });
  } catch (error) {
    clearTimeout(timer);
    throw mapFetchError(error);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    if (response.status === 404) {
      throw new OllamaHttpError(
        "model_unavailable",
        `Ollama model "${options.model}" was not found. Run: ollama pull ${options.model}`,
        404,
      );
    }
    if (/not found|unknown model/i.test(bodyText)) {
      throw new OllamaHttpError(
        "model_unavailable",
        `Ollama model "${options.model}" was not found. Run: ollama pull ${options.model}`,
        response.status,
      );
    }
    throw new OllamaHttpError(
      "provider_error",
      `Ollama request failed (${response.status}).`,
      response.status,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new OllamaHttpError(
      "provider_error",
      "Ollama returned a non-JSON HTTP body.",
    );
  }

  const content = extractMessageContent(payload);
  if (!content || !content.trim()) {
    throw new OllamaHttpError(
      "empty_response",
      "Ollama returned an empty response.",
    );
  }
  return content;
}

function extractMessageContent(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const message = (payload as { message?: { content?: unknown } }).message;
  if (message && typeof message.content === "string") {
    return message.content;
  }
  // Some Ollama variants expose top-level response for /api/generate.
  const response = (payload as { response?: unknown }).response;
  if (typeof response === "string") {
    return response;
  }
  return null;
}

function mapFetchError(error: unknown): OllamaHttpError {
  if (error instanceof OllamaHttpError) {
    return error;
  }
  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  if (
    name === "AbortError" ||
    /timeout|aborted|AbortError/i.test(message)
  ) {
    return new OllamaHttpError(
      "timeout",
      "Ollama request timed out.",
    );
  }
  if (
    /ECONNREFUSED|ENOTFOUND|ECONNRESET|fetch failed|network|Failed to fetch/i.test(
      message,
    )
  ) {
    return new OllamaHttpError(
      "provider_unavailable",
      "Ollama is not running or unreachable. Start Ollama and try again.",
    );
  }
  return new OllamaHttpError(
    "provider_error",
    "Ollama request failed.",
  );
}

/** Strip optional markdown fences before JSON.parse. */
export function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  return trimmed;
}
