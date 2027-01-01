/** Time limit for one Drive or auth-worker request, body included. */
export const NETWORK_TIMEOUT_MS = 30_000;

/** True for what fetch or a body read throws when its signal aborts or times out (a DOMException). */
export function isAbortError(e: unknown): boolean {
  return typeof e === "object" && e !== null && "name" in e && (e.name === "TimeoutError" || e.name === "AbortError");
}
