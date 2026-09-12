import type { ExtractionResult } from "../types/product";

export class ImportApiError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "ImportApiError";
    this.code = code;
  }
}

export async function importSharedCart(
  url: string,
): Promise<ExtractionResult> {
  const response = await fetch("/api/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  const data = (await response.json().catch(() => null)) as
    | ExtractionResult
    | { error?: string; code?: string }
    | null;

  if (!response.ok) {
    const message =
      data && "error" in data && typeof data.error === "string"
        ? data.error
        : "Import failed";
    const code =
      data && "code" in data && typeof data.code === "string"
        ? data.code
        : "import_failed";
    throw new ImportApiError(message, code);
  }

  if (!data || !("products" in data) || !Array.isArray(data.products)) {
    throw new ImportApiError("Import failed", "malformed_response");
  }

  return data;
}
