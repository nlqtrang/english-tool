import type { QueueItem, Rating } from "@english-tool/core";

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
 * The session in progress outlives the Review component for the rest of this page load, so
 * leaving for card edit (E) and coming back resumes at the same card. It is only resumed on
 * a return from card edit; any other visit to Review starts fresh.
 */
let kept: Session | null = null;
let returning = false;

/** Called on every session change while Review is mounted. */
export function keepSession(session: Session | null): void {
  kept = session;
}

/** On mount: the kept session if this is a return from card edit, otherwise nothing. */
export function resumeSession(): Session | null {
  const session = returning ? kept : null;
  returning = false;
  kept = session;
  try {
    // A return through the browser's Back button leaves the key behind; it is spent now.
    sessionStorage.removeItem(RETURN_TO_KEY);
  } catch {
    // Storage unavailable (privacy mode): nothing to clean up.
  }
  return session;
}

/** Before opening card edit: remember the session and where to come back to. */
export function leaveForEdit(returnTo: string): void {
  returning = kept !== null;
  try {
    sessionStorage.setItem(RETURN_TO_KEY, returnTo);
  } catch {
    // Without sessionStorage CardEdit falls back to its default destination.
  }
}
