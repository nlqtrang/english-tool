import { isLookupError } from "../lookup/errors";
import { geminiExtras } from "../lookup/gemini";
import { canonicalJson } from "../sync/canonical";
import type { Card, LookupExtras } from "../types";
import type { EnrichDeps } from "./enrich";
import type { CardRepository } from "./repository";

const MAX_PER_RUN = 10;

/**
 * Same shape as EnrichDeps. `now` is accepted for symmetry but not used: a backfill write
 * keeps the card's `updatedAt` (see backfillExtras).
 */
export type BackfillDeps = EnrichDeps;

// Only guards overlapping runs in one JS context; a fresh service worker or tab starts at false.
let running = false;

function needsExtras(card: Card): boolean {
  return (
    card.status === "complete" &&
    card.deletedAt === null &&
    (card.kind === "word" || card.kind === "phrase") &&
    card.data !== null &&
    card.data.extras === undefined
  );
}

/**
 * Fill `data.extras` of complete, live word/phrase cards saved before extras existed
 * (oldest first, max 10 per run) with the small extras-only Gemini call. Without a key it
 * does nothing. Stops when Gemini itself is unavailable (quota, offline, invalid key); the
 * next run retries. A card Gemini answers badly for is skipped.
 *
 * Each card is re-read before the write and skipped unless it is exactly the card that was
 * read. The write changes only `data.extras` and keeps `updatedAt`, so it never looks newer
 * than a concurrent content edit on another device; the sync merge carries the extras over
 * to whichever copy wins. Returns the number of cards written.
 */
export async function backfillExtras(repo: CardRepository, deps: BackfillDeps): Promise<number> {
  if (running) return 0;
  running = true;
  let done = 0;
  const lock = deps.lock ?? (<T>(fn: () => Promise<T>): Promise<T> => fn());
  try {
    const apiKey = await deps.getApiKey();
    if (!apiKey) return 0;
    const todo = (await repo.all())
      .filter(needsExtras)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, MAX_PER_RUN);
    for (const card of todo) {
      const ctx = card.contexts.at(-1);
      let extras: LookupExtras;
      try {
        extras = await geminiExtras(
          { headword: card.headword, kind: card.kind, senseKey: card.senseKey, context: ctx?.sentence ?? "" },
          apiKey,
          deps.fetchFn,
        );
      } catch (e) {
        if (isLookupError(e) && (e.kind === "quota" || e.kind === "offline" || e.kind === "invalid-key")) break;
        continue; // bad-response for this card only → try the next card
      }
      const found = extras;
      const before = canonicalJson(card);
      const written = await lock(async () => {
        const fresh = await repo.get(card.id);
        // Edited, reviewed, merged or deleted meanwhile: leave it for a later run.
        if (!fresh || fresh.data === null || canonicalJson(fresh) !== before) return false;
        await repo.put({ ...fresh, data: { ...fresh.data, extras: found } });
        return true;
      });
      if (written) done++;
    }
  } finally {
    running = false;
  }
  return done;
}
