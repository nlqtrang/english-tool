import type { CardRepository } from "../cards/repository";
import type { Card, CardSet, Settings } from "../types";
import { canonicalJson } from "./canonical";
import { mergeSnapshots } from "./merge";
import type { Stamped, SyncMeta, SyncSnapshot } from "./types";

/** One device's storage as sync sees it. */
export interface LocalSide {
  repo: CardRepository;
  getGeminiKey(): Promise<string | null>;
  setGeminiKey(k: string | null): Promise<void>;
}

/**
 * Stamp a local value. Unchanged since the last sync → keep the synced stamp; changed →
 * stamp `now` (at least one past the synced stamp, so a local change always beats it);
 * never synced → 0, so the remote value wins on a fresh device.
 */
function stamp<T>(current: T, last: Stamped<T> | undefined, now: number): Stamped<T> {
  if (!last) return { value: current, updatedAt: 0 };
  if (canonicalJson(current) === canonicalJson(last.value)) return { value: current, updatedAt: last.updatedAt };
  return { value: current, updatedAt: Math.max(now, last.updatedAt + 1) };
}

export async function readLocal(side: LocalSide, meta: SyncMeta, now: number): Promise<SyncSnapshot> {
  const cards = await side.repo.all();
  const sets = await side.repo.allSets();
  return {
    cards: Object.fromEntries(cards.map((c) => [c.id, c])),
    sets: Object.fromEntries(sets.map((s) => [s.id, s])),
    settings: stamp(await side.repo.getSettings(), meta.lastSynced?.settings, now),
    geminiKey: stamp(await side.getGeminiKey(), meta.lastSynced?.geminiKey, now),
  };
}

/** The settings and Gemini key exactly as `readLocal` read them (the stamped `value`s). */
export interface ReadValues {
  settings: Settings;
  geminiKey: string | null;
}

/**
 * Write a merged snapshot locally. It is merged again with what is stored right now
 * (mergeSnapshots, so identity dedupe and folding of work from dedupe losers apply to the
 * local copies too), and anything saved while the sync was running is kept. Returns the
 * number of cards written.
 *
 * Settings and the key are compare-and-set against `read`: if the stored value changed
 * since `readLocal`, the user saved during the sync, so their value is kept and not
 * overwritten. It then differs from the value recorded in `lastSynced`, so the next
 * `readLocal` stamps it `now` and it wins the next merge.
 */
export async function applyLocal(side: LocalSide, merged: SyncSnapshot, read: ReadValues): Promise<number> {
  const currentCards = await side.repo.all();
  const currentSets = await side.repo.allSets();
  const current: SyncSnapshot = {
    cards: Object.fromEntries(currentCards.map((c) => [c.id, c])),
    sets: Object.fromEntries(currentSets.map((s) => [s.id, s])),
    settings: merged.settings,
    geminiKey: merged.geminiKey,
  };
  const final = mergeSnapshots(current, merged);
  const storedCards = new Map(currentCards.map((c) => [c.id, canonicalJson(c)]));
  const storedSets = new Map(currentSets.map((s) => [s.id, canonicalJson(s)]));

  const cardWrites: Card[] = Object.values(final.cards).filter((c) => storedCards.get(c.id) !== canonicalJson(c));
  if (cardWrites.length > 0) await side.repo.putMany(cardWrites);
  const setWrites: CardSet[] = Object.values(final.sets).filter((s) => storedSets.get(s.id) !== canonicalJson(s));
  if (setWrites.length > 0) await side.repo.putSets(setWrites);

  // Re-read right before each write to keep the compare-and-set window as small as possible.
  const storedSettings = canonicalJson(await side.repo.getSettings());
  if (storedSettings === canonicalJson(read.settings) && storedSettings !== canonicalJson(merged.settings.value)) {
    await side.repo.putSettings(merged.settings.value);
  }
  const storedKey = await side.getGeminiKey();
  if (storedKey === read.geminiKey && storedKey !== merged.geminiKey.value) await side.setGeminiKey(merged.geminiKey.value);
  return cardWrites.length;
}
