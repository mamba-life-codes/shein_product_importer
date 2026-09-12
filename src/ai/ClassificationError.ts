export class ClassificationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ClassificationError";
    this.code = code;
  }
}
