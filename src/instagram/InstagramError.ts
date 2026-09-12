export class InstagramError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "InstagramError";
    this.code = code;
  }
}
