import type { QueueItem, Rating } from "@english-tool/core";
import { href, parseHash } from "../../router";

export interface Session {
  queue: QueueItem[];
  pos: number;
  revealed: boolean;
  flipped: boolean;
  counts: Record<Rating, number>;
  /** The rating whose write failed on the current card; cleared on success, skip or the next card. */
  failed: Rating | null;
}

/**
 * Where card edit returns to after save, delete or cancel (contract with CardEdit): a hash
 * route starting with "#/". CardEdit reads it, removes it and navigates there.
 */
export const RETURN_TO_KEY = "et:return-to";

/*
 * A session left for card edit (E) outlives the Review component for the rest of this page
 * load, so coming back resumes at the same card. It is resumed only by the next Review mount,
 * and only if that mount is at the route it left for edit; a mount at any other route (e.g.
 * another set's "review this set") starts fresh. Either way the kept session is spent.
 */
let kept: { session: Session; returnTo: string } | null = null;

/** Both hashes name the same route ("" and "#/review" are both the unfiltered review). */
function sameRoute(a: string, b: string): boolean {
  return href(parseHash(a)) === href(parseHash(b));
}

/** On mount: the kept session if Review is back at the route it left for edit, otherwise nothing. */
export function resumeSession(): Session | null {
  const left = kept;
  kept = null;
  try {
    // A return through the browser's Back button leaves the key behind; it is spent now.
    sessionStorage.removeItem(RETURN_TO_KEY);
  } catch {
    // Storage unavailable (privacy mode): nothing to clean up.
  }
  return left !== null && sameRoute(window.location.hash, left.returnTo) ? left.session : null;
}

/** Before opening card edit: keep the session as shown now and where to come back to. */
export function leaveForEdit(returnTo: string, session: Session | null): void {
  kept = session !== null ? { session, returnTo } : null;
  try {
    sessionStorage.setItem(RETURN_TO_KEY, returnTo);
  } catch {
    // Without sessionStorage CardEdit falls back to its default destination.
  }
}
