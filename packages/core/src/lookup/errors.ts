export type LookupErrorKind = "no-key" | "invalid-key" | "quota" | "offline" | "bad-response";

export class LookupError extends Error {
  readonly kind: LookupErrorKind;
  constructor(kind: LookupErrorKind, message: string) {
    super(message);
    this.name = "LookupError";
    this.kind = kind;
  }
}

export function isLookupError(e: unknown): e is LookupError {
  return e instanceof LookupError;
}
