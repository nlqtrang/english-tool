import { cardKey } from "../cards/identity";
import type { CaptureContext, Card, CardSet, ScheduleState } from "../types";
import { canonicalJson, compareStrings } from "./canonical";
import type { Stamped, SyncSnapshot } from "./types";

// Every rule below is a total order or a set union, so the merge is commutative,
// associative and idempotent: devices converge no matter who syncs first.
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
 * review on one device and an edit on another both survive.
 */
export function mergeCard(a: Card, b: Card): Card {
  if (a.deletedAt !== null || b.deletedAt !== null) {
    if (a.deletedAt === null) return b;
    if (b.deletedAt === null) return a;
    return pickTombstone(a, b);
  }
  const base = newerContent(a, b);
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
 */
function foldGroup(survivor: Card, group: Card[]): Card {
  const base = group.reduce(newerContent);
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

/** Among live complete cards, one card per `cardKey`; the others become tombstones. */
function dedupeByIdentity(cards: Map<string, Card>): void {
  const groups = new Map<string, Card[]>();
  for (const card of cards.values()) {
    if (card.deletedAt !== null || card.status !== "complete") continue;
    const key = cardKey(card.headword, card.senseKey);
    const group = groups.get(key);
    if (group) group.push(card);
    else groups.set(key, [card]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const survivor = group.reduce((s, c) =>
      c.createdAt < s.createdAt || (c.createdAt === s.createdAt && compareStrings(c.id, s.id) < 0) ? c : s,
    );
    const folded = foldGroup(survivor, group);
    cards.set(folded.id, folded);
    for (const loser of group) {
      if (loser.id !== survivor.id) cards.set(loser.id, { ...loser, deletedAt: folded.updatedAt, updatedAt: folded.updatedAt });
    }
  }
}

/** Deterministic merge of two snapshots (pure; inputs are not modified). */
export function mergeSnapshots(a: SyncSnapshot, b: SyncSnapshot): SyncSnapshot {
  const cards = new Map<string, Card>();
  for (const id of sortedUnion(Object.keys(a.cards), Object.keys(b.cards))) {
    const x = own(a.cards, id);
    const y = own(b.cards, id);
    const merged = x && y ? mergeCard(x, y) : (x ?? y);
    if (merged) cards.set(id, merged);
  }
  dedupeByIdentity(cards);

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
