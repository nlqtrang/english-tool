import { z } from "zod";
import type { KeyValueStore } from "../kv";
import { LangSchema, ThemeSettingSchema } from "../schemas";
import type { Card, CardSet, Settings } from "../types";
import { cardKey } from "./identity";

const CARDS = "cards:v1";
const SETS = "sets:v1";
/** Storage key of the settings entry; extension pages watch it to apply changes live. */
export const SETTINGS_KEY = "settings:v1";

export const DEFAULT_SETTINGS: Settings = {
  displayMode: "full",
  lookupTrigger: "auto",
  activeSetId: null,
  language: "vi",
  theme: "system",
};

/** One schema per settings field, so a single bad field never discards the others. */
const SETTINGS_FIELDS: { [K in keyof Settings]: z.ZodType<Settings[K]> } = {
  displayMode: z.enum(["full", "compact"]),
  lookupTrigger: z.enum(["auto", "shortcut"]),
  activeSetId: z.string().nullable(),
  language: LangSchema,
  theme: ThemeSettingSchema,
};

const StoredObjectSchema = z.record(z.string(), z.unknown());

/**
 * Validates stored settings field by field: a missing or invalid field falls back to its default,
 * valid fields are kept, and unknown fields are dropped.
 */
function parseStoredSettings(raw: unknown): Settings {
  const parsed = StoredObjectSchema.safeParse(raw);
  const stored = parsed.success ? parsed.data : {};
  const field = <K extends keyof Settings>(key: K): Settings[K] => {
    const value = SETTINGS_FIELDS[key].safeParse(stored[key]);
    return value.success ? value.data : DEFAULT_SETTINGS[key];
  };
  return {
    displayMode: field("displayMode"),
    lookupTrigger: field("lookupTrigger"),
    activeSetId: field("activeSetId"),
    language: field("language"),
    theme: field("theme"),
  };
}

export interface CardRepository {
  all(): Promise<Card[]>;
  get(id: string): Promise<Card | undefined>;
  put(card: Card): Promise<void>;
  /** One read-modify-write for many cards (import, set deletion, sync apply). */
  putMany(cards: Card[]): Promise<void>;
  /** A live, complete card with this identity. */
  findByKey(headword: string, senseKey: string): Promise<Card | undefined>;
  /** A live, pending card saved for the same normalized text (keyless saves dedupe on this). */
  findPending(headword: string): Promise<Card | undefined>;
  allSets(): Promise<CardSet[]>;
  putSet(set: CardSet): Promise<void>;
  /** Writes many sets with one read and one write. */
  putSets(sets: CardSet[]): Promise<void>;
  getSettings(): Promise<Settings>;
  putSettings(s: Settings): Promise<void>;
}

/**
 * Cards live in one map under one key, so every write is read-modify-write. Writes are
 * queued so two concurrent writers never both read the old map and drop each other's card.
 */
export function createRepository(kv: KeyValueStore): CardRepository {
  const cards = async () => (await kv.get<Record<string, Card>>(CARDS)) ?? {};
  const sets = async () => (await kv.get<Record<string, CardSet>>(SETS)) ?? {};

  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };

  const live = async () => Object.values(await cards()).filter((c) => c.deletedAt === null);

  return {
    async all() {
      return Object.values(await cards());
    },
    async get(id) {
      return (await cards())[id];
    },
    put(card) {
      return serial(async () => {
        const map = await cards();
        map[card.id] = card;
        await kv.set(CARDS, map);
      });
    },
    putMany(list) {
      return serial(async () => {
        if (list.length === 0) return;
        const map = await cards();
        for (const card of list) map[card.id] = card;
        await kv.set(CARDS, map);
      });
    },
    async findByKey(headword, senseKey) {
      const key = cardKey(headword, senseKey);
      return (await live()).find((c) => c.status === "complete" && cardKey(c.headword, c.senseKey) === key);
    },
    async findPending(headword) {
      const key = cardKey(headword, "");
      return (await live()).find((c) => c.status === "pending" && cardKey(c.headword, c.senseKey) === key);
    },
    async allSets() {
      return Object.values(await sets());
    },
    putSet(set) {
      return serial(async () => {
        const map = await sets();
        map[set.id] = set;
        await kv.set(SETS, map);
      });
    },
    putSets(list) {
      return serial(async () => {
        if (list.length === 0) return;
        const map = await sets();
        for (const set of list) map[set.id] = set;
        await kv.set(SETS, map);
      });
    },
    async getSettings() {
      return parseStoredSettings(await kv.get<unknown>(SETTINGS_KEY));
    },
    putSettings(s) {
      return serial(() => kv.set(SETTINGS_KEY, s));
    },
  };
}
