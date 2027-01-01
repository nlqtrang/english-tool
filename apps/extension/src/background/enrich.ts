import { backfillExtras, enrichAllPending, type CardRepository } from "@english-tool/core";
import type { Lock } from "./lock";

export const ENRICH_ALARM = "enrich";
export const ENRICH_PERIOD_MINUTES = 15;

export interface BackgroundEnrichDeps {
  fetchFn: typeof fetch;
  getApiKey: () => Promise<string | null>;
  lock: Lock;
}

/**
 * Fill pending cards with Gemini (core `enrichAllPending`: oldest first, max 20 per run,
 * stops when Gemini is unavailable, skips a card Gemini fails on), then backfill the extras
 * of old complete cards (core `backfillExtras`: max 10 per run, same stop rules). Card
 * writes run under the extension's lock so they never interleave with router writes or a
 * sync's apply. A failure in the first step does not skip the second. Returns the number of
 * cards written.
 */
export async function enrichAndBackfill(repo: CardRepository, deps: BackgroundEnrichDeps): Promise<number> {
  const core = { fetchFn: deps.fetchFn, getApiKey: deps.getApiKey, lock: deps.lock, now: Date.now };
  let written = 0;
  try {
    written += await enrichAllPending(repo, core);
  } catch {
    console.error("[english-tool] enrichment failed");
  }
  try {
    written += await backfillExtras(repo, core);
  } catch {
    console.error("[english-tool] extras backfill failed");
  }
  return written;
}
