import type { z } from "zod";

/**
 * Cross-tab coordination for the web app: Web Locks for mutual exclusion and a
 * BroadcastChannel for "something changed" messages. Both degrade to this tab only when
 * the browser lacks them.
 */

/** Held for every repository write and every settings read-modify-write. */
export const WRITE_LOCK = "english-tool:write";
/** Held for a whole sync run (and for sign-out / sync-meta edits). */
export const SYNC_LOCK = "english-tool:sync";
/** Held while pending cards are enriched, so two tabs do not spend Gemini quota twice. */
export const ENRICH_LOCK = "english-tool:enrich";

function lockManager(): LockManager | null {
  const nav: Navigator | undefined = globalThis.navigator;
  return nav !== undefined && "locks" in nav ? nav.locks : null;
}

// Fallback without Web Locks: exclusion inside this tab only.
const localTails = new Map<string, Promise<unknown>>();
/** Holder plus waiters per lock; updated synchronously, so tryLock never sees a stale value. */
const localUsers = new Map<string, number>();

function localExclusive<T>(name: string, fn: () => Promise<T>): Promise<T> {
  localUsers.set(name, (localUsers.get(name) ?? 0) + 1);
  const prev = localTails.get(name) ?? Promise.resolve();
  const run = prev.then(async () => {
    try {
      return await fn();
    } finally {
      const left = (localUsers.get(name) ?? 1) - 1;
      if (left > 0) localUsers.set(name, left);
      else {
        localUsers.delete(name);
        localTails.delete(name);
      }
    }
  });
  localTails.set(name, run.catch(() => undefined));
  return run;
}

/**
 * Runs `fn` while holding the exclusive lock `name`, waiting for it if another tab holds it.
 * Not reentrant: calling withLock(name) again inside `fn` deadlocks.
 */
export function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = lockManager();
  if (!locks) return localExclusive(name, fn);
  return locks.request(name, () => fn());
}

export type TryLockResult<T> = { acquired: true; value: T } | { acquired: false };

/** Runs `fn` under the lock only if nobody holds it right now; otherwise does nothing. */
export async function tryLock<T>(name: string, fn: () => Promise<T>): Promise<TryLockResult<T>> {
  const locks = lockManager();
  if (!locks) {
    if ((localUsers.get(name) ?? 0) > 0) return { acquired: false };
    return { acquired: true, value: await localExclusive(name, fn) };
  }
  return locks.request(name, { ifAvailable: true }, async (lock): Promise<TryLockResult<T>> => {
    if (!lock) return { acquired: false };
    return { acquired: true, value: await fn() };
  });
}

export interface TabChannel<T> {
  /** Delivered to every other tab of this origin (never back to this one). */
  post(msg: T): void;
  subscribe(fn: (msg: T) => void): () => void;
}

/** A BroadcastChannel whose incoming messages are validated; a no-op without BroadcastChannel. */
export function openTabChannel<T>(name: string, schema: z.ZodType<T>): TabChannel<T> {
  const listeners = new Set<(msg: T) => void>();
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(name) : null;
  channel?.addEventListener("message", (e: MessageEvent<unknown>) => {
    const parsed = schema.safeParse(e.data);
    if (!parsed.success) return; // another app version or junk: ignore
    for (const fn of [...listeners]) fn(parsed.data);
  });
  return {
    post(msg) {
      try {
        channel?.postMessage(msg);
      } catch {
        // Channel closed (page unloading); other tabs refresh on their next change.
      }
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
