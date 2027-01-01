export type AuthErrorKind = "signed-out" | "reauth" | "offline" | "upstream";

export class AuthError extends Error {
  readonly kind: AuthErrorKind;
  constructor(kind: AuthErrorKind, message: string) {
    super(message);
    this.name = "AuthError";
    this.kind = kind;
  }
}

export function isAuthError(e: unknown): e is AuthError {
  return e instanceof AuthError;
}
