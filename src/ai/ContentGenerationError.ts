export class ContentGenerationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ContentGenerationError";
    this.code = code;
  }
}
