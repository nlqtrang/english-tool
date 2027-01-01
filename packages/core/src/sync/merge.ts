import { cardKey } from "../cards/identity";
import type { CaptureContext, Card, CardSet, ScheduleState } from "../types";
import { canonicalJson, compareStrings } from "./canonical";
import type { Stamped, SyncSnapshot } from "./types";

// The merge is deterministic, commutative (merge(a, b) equals merge(b, a)) and
// idempotent. It is not associative: with three or more devices, the order in
// which they sync can change the result.
// Comparisons never use the locale (compareStrings) or the clock.

function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function sortedUnion(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])].sort(compareStrings);
}

/** Smaller canonical JSON wins a full tie. */
function smallerJson<T>(a: T, b: T): T {
  return compareStrings(canonicalJson(a), canonicalJson(b)) <= 0 ? a : b;
}

/** Both deleted: the earlier deletion wins, tie → smaller canonical JSON. */
function pickTombstone<T extends { deletedAt: number | null }>(a: T, b: T): T {
  const da = a.deletedAt ?? 0;
  const db = b.deletedAt ?? 0;
  if (da !== db) return da < db ? a : b;
  return smallerJson(a, b);
}

/** Card content for tie-breaks: everything except the fields merged on their own. */
function contentJson(card: Card): string {
  const { schedules: _schedules, lastLookupLapseDay: _lapse, contexts: _contexts, ...content } = card;
  return canonicalJson(content);
}

/** Content winner: larger `updatedAt`, tie → smaller content JSON. */
function newerContent(a: Card, b: Card): Card {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return compareStrings(contentJson(a), contentJson(b)) <= 0 ? a : b;
}

/**
 * Extras carry-over: a backfill writes `data.extras` without bumping `updatedAt`, so a
 * content winner may lack extras that another copy of the same identity has. The winner
 * takes them. With several candidates the newest copy wins, tie → smaller canonical JSON of
 * the extras, so the result does not depend on argument or fold order.
 */
function withCarriedExtras(base: Card, others: Card[]): Card {
  if (base.data === null || base.data.extras !== undefined) return base;
  const key = cardKey(base.headword, base.senseKey);
  let best: Card | undefined;
  for (const other of others) {
    if (other.data?.extras === undefined || cardKey(other.headword, other.senseKey) !== key) continue;
    if (
      !best ||
      other.updatedAt > best.updatedAt ||
      (other.updatedAt === best.updatedAt &&
        compareStrings(canonicalJson(other.data.extras), canonicalJson(best.data?.extras)) < 0)
    ) {
      best = other;
    }
  }
  const extras = best?.data?.extras;
  return extras === undefined ? base : { ...base, data: { ...base.data, extras } };
}

/** Later review wins (never reviewed lowest), tie → more reps, tie → smaller canonical JSON. */
export function pickSchedule(a: ScheduleState, b: ScheduleState): ScheduleState {
  const ra = a.lastReview ?? Number.NEGATIVE_INFINITY;
  const rb = b.lastReview ?? Number.NEGATIVE_INFINITY;
  if (ra !== rb) return ra > rb ? a : b;
  if (a.reps !== b.reps) return a.reps > b.reps ? a : b;
  return smallerJson(a, b);
}

function pickProduction(a: ScheduleState | null, b: ScheduleState | null): ScheduleState | null {
  if (a === null) return b;
  if (b === null) return a;
  return pickSchedule(a, b);
}

/** Larger local day string, null lowest. */
function laterDay(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return compareStrings(a, b) >= 0 ? a : b;
}

/** Same sentence on both sides: the first sighting wins, tie → smaller canonical JSON. */
function pickContext(a: CaptureContext, b: CaptureContext): CaptureContext {
  if (a.seenAt !== b.seenAt) return a.seenAt < b.seenAt ? a : b;
  return smallerJson(a, b);
}

/** Union by `sentence`, sorted by `seenAt` ascending (tie → `sentence`). */
function unionContexts(lists: CaptureContext[][]): CaptureContext[] {
  const bySentence = new Map<string, CaptureContext>();
  for (const list of lists) {
    for (const ctx of list) {
      const current = bySentence.get(ctx.sentence);
      bySentence.set(ctx.sentence, current ? pickContext(current, ctx) : ctx);
    }
  }
  return [...bySentence.values()].sort((x, y) => x.seenAt - y.seenAt || compareStrings(x.sentence, y.sentence));
}

/**
 * Merge two versions of the same card id. A tombstone always wins. Otherwise content is
 * last-write-wins on `updatedAt`, while contexts, each review direction's schedule and
 * the lookup-lapse day are merged on their own — reviews do not bump `updatedAt`, so a
 * review on one device and an edit on another both survive. A content winner without
 * `data.extras` takes them from the other copy (see withCarriedExtras).
 */
export function mergeCard(a: Card, b: Card): Card {
  if (a.deletedAt !== null || b.deletedAt !== null) {
    if (a.deletedAt === null) return b;
    if (b.deletedAt === null) return a;
    return pickTombstone(a, b);
  }
  const base = withCarriedExtras(newerContent(a, b), [a, b]);
  return {
    ...base,
    contexts: unionContexts([a.contexts, b.contexts]),
    schedules: {
      recognition: pickSchedule(a.schedules.recognition, b.schedules.recognition),
      production: pickProduction(a.schedules.production, b.schedules.production),
    },
    lastLookupLapseDay: laterDay(a.lastLookupLapseDay, b.lastLookupLapseDay),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  };
}

/** Merge two versions of the same set id: tombstone wins, else larger `updatedAt`, tie → canonical JSON. */
export function mergeSet(a: CardSet, b: CardSet): CardSet {
  if (a.deletedAt !== null || b.deletedAt !== null) {
    if (a.deletedAt === null) return b;
    if (b.deletedAt === null) return a;
    return pickTombstone(a, b);
  }
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return smallerJson(a, b);
}

function pickSettings<T>(a: Stamped<T>, b: Stamped<T>): Stamped<T> {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return smallerJson(a, b);
}

function pickGeminiKey(a: Stamped<string | null>, b: Stamped<string | null>): Stamped<string | null> {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  if ((a.value === null) !== (b.value === null)) return a.value !== null ? a : b;
  return smallerJson(a, b);
}

/**
 * Fold a group of live cards with the same identity into the survivor (smallest
 * `createdAt`, tie → smaller `id`). Content comes from the newest card, as in mergeCard;
 * contexts and `setIds` are unioned, `productive` is OR-ed, schedules use pickSchedule.
 * A content winner without `data.extras` takes them from the group (see withCarriedExtras).
 */
function foldGroup(survivor: Card, group: Card[]): Card {
  const base = withCarriedExtras(group.reduce(newerContent), group);
  const maxUpdatedAt = Math.max(...group.map((c) => c.updatedAt));
  const extraSetIds = [...new Set(group.flatMap((c) => c.setIds))]
    .filter((id) => !base.setIds.includes(id))
    .sort(compareStrings);
  const folded: Card = {
    ...base,
    id: survivor.id,
    createdAt: survivor.createdAt,
    setIds: [...base.setIds, ...extraSetIds],
    productive: group.some((c) => c.productive),
    contexts: unionContexts(group.map((c) => c.contexts)),
    schedules: {
      recognition: group.map((c) => c.schedules.recognition).reduce(pickSchedule),
      production: group.map((c) => c.schedules.production).reduce(pickProduction),
    },
    lastLookupLapseDay: group.map((c) => c.lastLookupLapseDay).reduce(laterDay),
    updatedAt: maxUpdatedAt,
  };
  // If the fold changed the survivor's content without a newer stamp, another device's copy
  // of the survivor (same `updatedAt`) could win the content tie-break and drop the folded
  // set memberships or edits. One millisecond more makes the folded card strictly newer.
  if (folded.updatedAt === survivor.updatedAt && contentJson(folded) !== contentJson(survivor)) {
    return { ...folded, updatedAt: maxUpdatedAt + 1 };
  }
  return folded;
}

/**
 * Among live complete cards, one card per `cardKey`; the others become tombstones.
 * `rescued` holds live cards that lost to a tombstone of their own id: when a live card
 * with the same identity survives, their work (reviews, contexts, sets, edits) is folded
 * into it, because that tombstone came from an identity merge on another device. With no
 * live twin the tombstone was a real deletion and the rescued card is dropped.
 */
function dedupeByIdentity(cards: Map<string, Card>, rescued: Card[]): void {
  const groups = new Map<string, Card[]>();
  for (const card of cards.values()) {
    if (card.deletedAt !== null || card.status !== "complete") continue;
    const key = cardKey(card.headword, card.senseKey);
    const group = groups.get(key);
    if (group) group.push(card);
    else groups.set(key, [card]);
  }
  const extras = new Map<string, Card[]>();
  for (const card of rescued) {
    const key = cardKey(card.headword, card.senseKey);
    if (!groups.has(key)) continue;
    const list = extras.get(key);
    if (list) list.push(card);
    else extras.set(key, [card]);
  }
  for (const [key, group] of groups) {
    const extra = extras.get(key) ?? [];
    if (group.length < 2 && extra.length === 0) continue;
    const survivor = group.reduce((s, c) =>
      c.createdAt < s.createdAt || (c.createdAt === s.createdAt && compareStrings(c.id, s.id) < 0) ? c : s,
    );
    const folded = foldGroup(survivor, [...group, ...extra]);
    cards.set(folded.id, folded);
    // Rescued cards keep the tombstone already stored under their id.
    for (const loser of group) {
      if (loser.id !== survivor.id) cards.set(loser.id, { ...loser, deletedAt: folded.updatedAt, updatedAt: folded.updatedAt });
    }
  }
}

/**
 * The live complete side when one version of a card is a tombstone and the other is not,
 * and both carry the same identity. A live copy whose identity changed since the tombstone
 * was written is not folded anywhere: it would move its work into an unrelated card.
 */
function liveAgainstTombstone(x: Card, y: Card): Card | undefined {
  const [live, dead] = x.deletedAt === null ? [x, y] : [y, x];
  if (live.deletedAt !== null || dead.deletedAt === null || live.status !== "complete") return undefined;
  return cardKey(live.headword, live.senseKey) === cardKey(dead.headword, dead.senseKey) ? live : undefined;
}

/**
 * Deterministic merge of two snapshots (pure; inputs are not modified). A tombstone always
 * wins for its own id; work on a live copy that lost to a dedupe tombstone is folded into
 * the surviving card of the same identity (see dedupeByIdentity).
 */
export function mergeSnapshots(a: SyncSnapshot, b: SyncSnapshot): SyncSnapshot {
  const cards = new Map<string, Card>();
  const rescued: Card[] = [];
  for (const id of sortedUnion(Object.keys(a.cards), Object.keys(b.cards))) {
    const x = own(a.cards, id);
    const y = own(b.cards, id);
    if (x && y) {
      const live = liveAgainstTombstone(x, y);
      if (live) rescued.push(live);
    }
    const merged = x && y ? mergeCard(x, y) : (x ?? y);
    if (merged) cards.set(id, merged);
  }
  dedupeByIdentity(cards, rescued);

  const sets = new Map<string, CardSet>();
  for (const id of sortedUnion(Object.keys(a.sets), Object.keys(b.sets))) {
    const x = own(a.sets, id);
    const y = own(b.sets, id);
    const merged = x && y ? mergeSet(x, y) : (x ?? y);
    if (merged) sets.set(id, merged);
  }

  return {
    cards: Object.fromEntries(cards),
    sets: Object.fromEntries(sets),
    settings: pickSettings(a.settings, b.settings),
    geminiKey: pickGeminiKey(a.geminiKey, b.geminiKey),
  };
}
