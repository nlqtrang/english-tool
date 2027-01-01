function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const VERIFIER_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"; // 64 chars, no modulo bias
const VERIFIER_LENGTH = 64;

/** PKCE (RFC 7636, S256): a 64-char verifier and its base64url SHA-256 challenge. */
export async function createPkce(): Promise<{ verifier: string; challenge: string }> {
  const random = crypto.getRandomValues(new Uint8Array(VERIFIER_LENGTH));
  let verifier = "";
  for (const b of random) verifier += VERIFIER_ALPHABET.charAt(b % 64);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: toBase64Url(new Uint8Array(digest)) };
}

/** Anti-CSRF `state` value: 32 random bytes, base64url. */
export function randomState(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}
