import { enrichPending, isLookupError, lookup, type CardRepository, type LookupDeps } from "@english-tool/core";

const MAX_PER_RUN = 20;
export const ENRICH_ALARM = "enrich";
export const ENRICH_PERIOD_MINUTES = 15;

let running = false;

/**
 * Fill pending cards (oldest first, max 20 per run) using each card's latest context.
 * Stops early on quota/offline errors — the next alarm retries.
 */
export async function enrichAllPending(repo: CardRepository, deps: LookupDeps, now: number): Promise<number> {
  if (running) return 0;
  running = true;
  let done = 0;
  try {
    const pending = (await repo.all())
      .filter((c) => c.status === "pending" && c.deletedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, MAX_PER_RUN);
    for (const card of pending) {
      const ctx = card.contexts.at(-1);
      try {
        const result = await lookup({ text: ctx?.formSeen || card.headword, context: ctx?.sentence ?? "" }, deps);
        await enrichPending(repo, card.id, result, now);
        if (result.source === "fallback") break; // Gemini unavailable — retry next run
        done++;
      } catch (e) {
        if (isLookupError(e) && (e.kind === "quota" || e.kind === "offline")) break;
      }
    }
  } finally {
    running = false;
  }
  return done;
}
