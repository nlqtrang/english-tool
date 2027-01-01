import { hasBeenReviewed, newSchedule, rate } from "../schedule";
import { classifyKind, localDay, normalizeText } from "../text";
import type { Capture, CaptureContext, Card, CardSet, LookupResult } from "../types";
import type { CardRepository } from "./repository";

function appendContext(contexts: CaptureContext[], ctx: CaptureContext): CaptureContext[] {
  if (contexts.some((c) => c.sentence === ctx.sentence)) return contexts;
  return [...contexts, ctx];
}

/**
 * The stored data with `extras` taken from a fresh lookup when the stored card has none yet
 * (absent = never fetched), so the backfill does not spend a request on what was just fetched.
 * Extras the card already has are kept.
 */
function withFreshExtras(data: LookupResult | null, result: LookupResult): LookupResult | null {
  if (data === null || data.extras !== undefined || result.extras === undefined) return data;
  return { ...data, extras: result.extras };
}

async function newCard(repo: CardRepository, capture: Capture, result: LookupResult | null, now: number): Promise<Card> {
  const { activeSetId } = await repo.getSettings();
  const text = normalizeText(capture.text);
  // Fallback data is shown but the card stays pending so Gemini fills sense/register later.
  const complete = result !== null && result.source === "gemini";
  return {
    id: crypto.randomUUID(),
    headword: complete ? result.headword : text,
    senseKey: complete ? result.contextSenseKey : "",
    kind: result ? result.kind : classifyKind(text),
    status: complete ? "complete" : "pending",
    data: result,
    contexts: [capture.context],
    setIds: activeSetId ? [activeSetId] : [],
    productive: false,
    schedules: { recognition: newSchedule(now), production: null },
    lastLookupLapseDay: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

/**
 * Save a selection. Without a lookup result the card is `pending` (filled in later by
 * enrichPending). With a result, an existing card of the same identity gets the new
 * context appended instead of a duplicate being created (and the result's extras, if the
 * card has none yet).
 */
export async function saveCapture(
  repo: CardRepository,
  capture: Capture,
  result: LookupResult | null,
  now: number,
): Promise<{ card: Card; created: boolean }> {
  if (result && result.source === "gemini") {
    const existing = await repo.findByKey(result.headword, result.contextSenseKey);
    if (existing) {
      const card: Card = {
        ...existing,
        data: withFreshExtras(existing.data, result),
        contexts: appendContext(existing.contexts, capture.context),
        updatedAt: now,
      };
      await repo.put(card);
      return { card, created: false };
    }
  } else {
    // Without Gemini there is no sense yet: the same text saved again joins the pending card.
    const pending = await repo.findPending(normalizeText(capture.text));
    if (pending) {
      const card: Card = {
        ...pending,
        contexts: appendContext(pending.contexts, capture.context),
        data: result ?? pending.data,
        updatedAt: now,
      };
      await repo.put(card);
      return { card, created: false };
    }
  }
  const card = await newCard(repo, capture, result, now);
  await repo.put(card);
  return { card, created: true };
}

/**
 * Fill a pending card; merges into an existing card if the identity now collides.
 * A fallback result only refreshes the shown data — the card stays pending.
 */
export async function enrichPending(repo: CardRepository, cardId: string, result: LookupResult, now: number): Promise<Card> {
  const pending = await repo.get(cardId);
  if (!pending) throw new Error(`card not found: ${cardId}`);
  if (result.source === "fallback") {
    const card: Card = { ...pending, data: result, kind: result.kind, updatedAt: now };
    await repo.put(card);
    return card;
  }
  const existing = await repo.findByKey(result.headword, result.contextSenseKey);
  if (existing && existing.id !== pending.id) {
    const merged: Card = {
      ...existing,
      data: withFreshExtras(existing.data, result),
      contexts: pending.contexts.reduce(appendContext, existing.contexts),
      setIds: [...new Set([...existing.setIds, ...pending.setIds])],
      productive: existing.productive || pending.productive,
      schedules: {
        ...existing.schedules,
        production: existing.schedules.production ?? pending.schedules.production,
      },
      updatedAt: now,
    };
    await repo.put(merged);
    await repo.put({ ...pending, deletedAt: now, updatedAt: now });
    return merged;
  }
  const card: Card = {
    ...pending,
    headword: result.headword,
    senseKey: result.contextSenseKey,
    kind: result.kind,
    data: result,
    status: "complete",
    updatedAt: now,
  };
  await repo.put(card);
  return card;
}

/**
 * Looking up an entry that is already stored counts as forgetting it: rate the
 * recognition schedule "again" — at most once per card per local day, and never
 * for a card that has not been reviewed yet. This is a review, not an edit, so
 * `updatedAt` is left unchanged (merge contract).
 */
export async function applyLookupLapse(repo: CardRepository, result: LookupResult, now: number): Promise<Card | null> {
  const card = await repo.findByKey(result.headword, result.contextSenseKey);
  if (!card) return null;
  const today = localDay(now);
  if (!hasBeenReviewed(card.schedules.recognition) || card.lastLookupLapseDay === today) return null;
  const updated: Card = {
    ...card,
    schedules: { ...card.schedules, recognition: rate(card.schedules.recognition, "again", now) },
    lastLookupLapseDay: today,
  };
  await repo.put(updated);
  return updated;
}

export async function setProductive(repo: CardRepository, cardId: string, on: boolean, now: number): Promise<Card> {
  const card = await repo.get(cardId);
  if (!card) throw new Error(`card not found: ${cardId}`);
  const updated: Card = {
    ...card,
    productive: on,
    schedules: { ...card.schedules, production: on ? (card.schedules.production ?? newSchedule(now)) : card.schedules.production },
    updatedAt: now,
  };
  await repo.put(updated);
  return updated;
}

export async function createSet(repo: CardRepository, name: string, now: number): Promise<CardSet> {
  const set: CardSet = { id: crypto.randomUUID(), name: name.trim(), createdAt: now, updatedAt: now, deletedAt: null };
  await repo.putSet(set);
  return set;
}

export async function renameSet(repo: CardRepository, id: string, name: string, now: number): Promise<CardSet> {
  const set = (await repo.allSets()).find((s) => s.id === id);
  if (!set) throw new Error(`set not found: ${id}`);
  const updated: CardSet = { ...set, name: name.trim(), updatedAt: now };
  await repo.putSet(updated);
  return updated;
}

/** Tombstones the set, removes it from every card, and clears it as the active set. */
export async function deleteSet(repo: CardRepository, id: string, now: number): Promise<void> {
  const set = (await repo.allSets()).find((s) => s.id === id);
  if (!set) return;
  await repo.putSet({ ...set, deletedAt: now, updatedAt: now });
  await repo.putMany(
    (await repo.all())
      .filter((card) => card.setIds.includes(id))
      .map((card) => ({ ...card, setIds: card.setIds.filter((s) => s !== id), updatedAt: now })),
  );
  const settings = await repo.getSettings();
  if (settings.activeSetId === id) await repo.putSettings({ ...settings, activeSetId: null });
}
