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
 * does nothing. When there is no answer to judge (quota, invalid key, offline, HTTP error
 * such as 5xx) it stops the run and writes nothing; the next run retries. When Gemini
 * answers without usable extras (blocked, unparseable, invalid), the card is marked
 * "fetched, none" with empty extras, so each old card costs one successful request, once.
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
        const answer = await geminiExtras(
          { headword: card.headword, kind: card.kind, senseKey: card.senseKey, context: ctx?.sentence ?? "" },
          apiKey,
          deps.fetchFn,
        );
        // A definitive answer without usable extras: record "fetched, none" (a fresh object).
        extras = answer.ok ? answer.extras : { wordFamily: [], prepositions: [], singleVerbs: [] };
      } catch {
        break; // no answer to judge (quota, key, offline, HTTP error): the next run retries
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
