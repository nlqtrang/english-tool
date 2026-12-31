import type { KeyValueStore } from "../kv";
import type { Card, CardSet, Settings } from "../types";
import { cardKey } from "./identity";

const CARDS = "cards:v1";
const SETS = "sets:v1";
const SETTINGS = "settings:v1";

export const DEFAULT_SETTINGS: Settings = { displayMode: "full", lookupTrigger: "auto", activeSetId: null };

export interface CardRepository {
  all(): Promise<Card[]>;
  get(id: string): Promise<Card | undefined>;
  put(card: Card): Promise<void>;
  /** Ignores deleted cards. */
  findByKey(headword: string, senseKey: string): Promise<Card | undefined>;
  allSets(): Promise<CardSet[]>;
  putSet(set: CardSet): Promise<void>;
  getSettings(): Promise<Settings>;
  putSettings(s: Settings): Promise<void>;
}

export function createRepository(kv: KeyValueStore): CardRepository {
  const cards = async () => (await kv.get<Record<string, Card>>(CARDS)) ?? {};
  const sets = async () => (await kv.get<Record<string, CardSet>>(SETS)) ?? {};

  return {
    async all() {
      return Object.values(await cards());
    },
    async get(id) {
      return (await cards())[id];
    },
    async put(card) {
      const map = await cards();
      map[card.id] = card;
      await kv.set(CARDS, map);
    },
    async findByKey(headword, senseKey) {
      const key = cardKey(headword, senseKey);
      return Object.values(await cards()).find(
        (c) => c.deletedAt === null && c.status === "complete" && cardKey(c.headword, c.senseKey) === key,
      );
    },
    async allSets() {
      return Object.values(await sets());
    },
    async putSet(set) {
      const map = await sets();
      map[set.id] = set;
      await kv.set(SETS, map);
    },
    async getSettings() {
      return { ...DEFAULT_SETTINGS, ...((await kv.get<Settings>(SETTINGS)) ?? {}) };
    },
    async putSettings(s) {
      await kv.set(SETTINGS, s);
    },
  };
}
