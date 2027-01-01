import type { CardRepository } from "../cards/repository";
import type { Card, CardSet } from "../types";
import { canonicalJson } from "./canonical";
import { mergeCard, mergeSet } from "./merge";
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

/**
 * Write a merged snapshot locally. Each card and set is merged again with what is stored
 * right now, so anything saved while the sync was running is kept. Returns the number of
 * cards written.
 */
export async function applyLocal(side: LocalSide, merged: SyncSnapshot): Promise<number> {
  const currentCards = new Map((await side.repo.all()).map((c) => [c.id, c]));
  const cardWrites: Card[] = [];
  for (const incoming of Object.values(merged.cards)) {
    const current = currentCards.get(incoming.id);
    const next = current ? mergeCard(current, incoming) : incoming;
    if (!current || canonicalJson(next) !== canonicalJson(current)) cardWrites.push(next);
  }
  if (cardWrites.length > 0) await side.repo.putMany(cardWrites);

  const currentSets = new Map((await side.repo.allSets()).map((s) => [s.id, s]));
  const setWrites: CardSet[] = [];
  for (const incoming of Object.values(merged.sets)) {
    const current = currentSets.get(incoming.id);
    const next = current ? mergeSet(current, incoming) : incoming;
    if (!current || canonicalJson(next) !== canonicalJson(current)) setWrites.push(next);
  }
  if (setWrites.length > 0) await side.repo.putSets(setWrites);

  if (canonicalJson(await side.repo.getSettings()) !== canonicalJson(merged.settings.value)) {
    await side.repo.putSettings(merged.settings.value);
  }
  if ((await side.getGeminiKey()) !== merged.geminiKey.value) await side.setGeminiKey(merged.geminiKey.value);
  return cardWrites.length;
}
