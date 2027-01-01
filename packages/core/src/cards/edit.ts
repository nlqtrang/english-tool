import type { Direction } from "../modes";
import { rate, type Rating } from "../schedule";
import type { Card, LookupResult } from "../types";
import type { CardRepository } from "./repository";

export type CardDataPatch = Partial<
  Pick<
    LookupResult,
    "meaningVi" | "definitionEn" | "contextMeaningVi" | "contextDefinitionEn" | "ipa" | "partOfSpeech" | "register"
  >
>;

async function getCard(repo: CardRepository, id: string): Promise<Card> {
  const card = await repo.get(id);
  if (!card || card.deletedAt !== null) throw new Error("card not found");
  return card;
}

/** Rate one direction. A review is not an edit: `updatedAt` is left untouched (merge contract). */
export async function reviewCard(
  repo: CardRepository,
  id: string,
  direction: Direction,
  rating: Rating,
  now: number,
): Promise<Card> {
  const card = await getCard(repo, id);
  const current = card.schedules[direction];
  if (current === null) throw new Error("direction not scheduled");
  const updated: Card = { ...card, schedules: { ...card.schedules, [direction]: rate(current, rating, now) } };
  await repo.put(updated);
  return updated;
}

export async function updateCardData(repo: CardRepository, id: string, patch: CardDataPatch, now: number): Promise<Card> {
  const card = await getCard(repo, id);
  if (card.data === null) throw new Error("card has no data to edit");
  const updated: Card = { ...card, data: { ...card.data, ...patch }, updatedAt: now };
  await repo.put(updated);
  return updated;
}

export async function deleteCard(repo: CardRepository, id: string, now: number): Promise<void> {
  const card = await getCard(repo, id);
  await repo.put({ ...card, deletedAt: now, updatedAt: now });
}

export async function setCardSets(repo: CardRepository, id: string, setIds: string[], now: number): Promise<Card> {
  const card = await getCard(repo, id);
  const updated: Card = { ...card, setIds: [...new Set(setIds)], updatedAt: now };
  await repo.put(updated);
  return updated;
}
