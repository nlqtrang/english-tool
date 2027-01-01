import { isLookupError } from "../lookup/errors";
import { geminiLookup } from "../lookup/gemini";
import type { LookupResult } from "../types";
import type { CardRepository } from "./repository";
import { enrichPending } from "./service";

const MAX_PER_RUN = 20;

export interface EnrichDeps {
  fetchFn: typeof fetch;
  getApiKey: () => Promise<string | null>;
  now: () => number;
  /**
   * Serializes each card write (re-read + write) with the caller's other card writes.
   * Without one, the write runs directly.
   */
  lock?: <T>(fn: () => Promise<T>) => Promise<T>;
}

// Only guards overlapping runs in one JS context; a fresh service worker or tab starts at false.
let running = false;

/**
 * Fill pending cards (oldest first, max 20 per run) with Gemini, using each card's latest
 * context. Without a key it does nothing: pending cards keep the data they were saved with
 * and nothing is rewritten. Stops when Gemini itself is unavailable (quota, offline,
 * invalid key); the next run retries. A card Gemini fails on for its own reasons is
 * skipped, not allowed to block the cards after it. Returns the number of cards written.
 */
export async function enrichAllPending(repo: CardRepository, deps: EnrichDeps): Promise<number> {
  if (running) return 0;
  running = true;
  let done = 0;
  const lock = deps.lock ?? (<T>(fn: () => Promise<T>): Promise<T> => fn());
  try {
    const apiKey = await deps.getApiKey();
    if (!apiKey) return 0;
    const pending = (await repo.all())
      .filter((c) => c.status === "pending" && c.deletedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, MAX_PER_RUN);
    for (const card of pending) {
      const ctx = card.contexts.at(-1);
      let result: LookupResult;
      try {
        result = await geminiLookup({ text: ctx?.formSeen || card.headword, context: ctx?.sentence ?? "" }, apiKey, deps.fetchFn);
      } catch (e) {
        if (isLookupError(e) && (e.kind === "quota" || e.kind === "offline" || e.kind === "invalid-key")) break;
        continue; // bad-response for this input only → try the next card
      }
      const found = result;
      const updated = await lock(async () => {
        const fresh = await repo.get(card.id);
        if (!fresh || fresh.status !== "pending" || fresh.deletedAt !== null) return false; // merged/deleted meanwhile
        await enrichPending(repo, card.id, found, deps.now());
        return true;
      });
      if (updated) done++;
    }
  } finally {
    running = false;
  }
  return done;
}
