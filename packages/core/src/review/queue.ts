import type { Direction } from "../modes";
import type { Card } from "../types";
import { cardTags } from "./tags";

export type ReviewFilter = { kind: "all" } | { kind: "set"; setId: string } | { kind: "tag"; tag: string };

export interface QueueItem {
  cardId: string;
  direction: Direction;
  due: number;
}

function matches(card: Card, filter: ReviewFilter): boolean {
  switch (filter.kind) {
    case "all":
      return true;
    case "set":
      return card.setIds.includes(filter.setId);
    case "tag":
      return cardTags(card).includes(filter.tag);
  }
}

/** Due review items, earliest first (tie: cardId). */
export function buildQueue(cards: Card[], filter: ReviewFilter, now: number): QueueItem[] {
  const items: QueueItem[] = [];
  for (const card of cards) {
    if (card.deletedAt !== null || card.status !== "complete" || !matches(card, filter)) continue;
    if (card.schedules.recognition.due <= now) {
      items.push({ cardId: card.id, direction: "recognition", due: card.schedules.recognition.due });
    }
    const production = card.schedules.production;
    if (card.productive && production !== null && production.due <= now) {
      items.push({ cardId: card.id, direction: "production", due: production.due });
    }
  }
  return items.sort((a, b) => a.due - b.due || (a.cardId < b.cardId ? -1 : a.cardId > b.cardId ? 1 : 0));
}
