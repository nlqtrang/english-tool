import { enrichPending, geminiLookup, isLookupError, type CardRepository, type LookupResult } from "@english-tool/core";
import type { Lock } from "./lock";

const MAX_PER_RUN = 20;
export const ENRICH_ALARM = "enrich";
export const ENRICH_PERIOD_MINUTES = 15;

export interface EnrichDeps {
  fetchFn: typeof fetch;
  getApiKey: () => Promise<string | null>;
  lock: Lock;
}

// Only guards overlapping runs inside one service-worker lifetime; a fresh worker starts at false.
let running = false;

/**
 * Fill pending cards (oldest first, max 20 per run) with Gemini, using each card's latest context.
 * Stops when Gemini itself is unavailable (no key, quota, offline, invalid key) — the next wake
 * or alarm retries. A card Gemini fails on for its own reasons is skipped, not allowed to block
 * the cards after it.
 */
export async function enrichAllPending(repo: CardRepository, deps: EnrichDeps): Promise<number> {
  if (running) return 0;
  running = true;
  let done = 0;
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
      const updated = await deps.lock(async () => {
        const fresh = await repo.get(card.id);
        if (!fresh || fresh.status !== "pending" || fresh.deletedAt !== null) return false; // merged/deleted meanwhile
        await enrichPending(repo, card.id, found, Date.now());
        return true;
      });
      if (updated) done++;
    }
  } finally {
    running = false;
  }
  return done;
}
