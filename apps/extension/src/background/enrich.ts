import { enrichAllPending as enrichAllPendingCore, type CardRepository } from "@english-tool/core";
import type { Lock } from "./lock";

export const ENRICH_ALARM = "enrich";
export const ENRICH_PERIOD_MINUTES = 15;

export interface EnrichDeps {
  fetchFn: typeof fetch;
  getApiKey: () => Promise<string | null>;
  lock: Lock;
}

/**
 * Fill pending cards with Gemini (core `enrichAllPending`: oldest first, max 20 per run,
 * stops when Gemini is unavailable, skips a card Gemini fails on). Card writes run under
 * the extension's lock so they never interleave with router writes or a sync's apply.
 */
export function enrichAllPending(repo: CardRepository, deps: EnrichDeps): Promise<number> {
  return enrichAllPendingCore(repo, { fetchFn: deps.fetchFn, getApiKey: deps.getApiKey, lock: deps.lock, now: Date.now });
}
