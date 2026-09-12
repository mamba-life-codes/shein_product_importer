export class TikTokConceptError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "TikTokConceptError";
    this.code = code;
  }
}
