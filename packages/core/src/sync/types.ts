import { z } from "zod";
import { DEFAULT_SETTINGS } from "../cards/repository";
import { CardSchema, CardSetSchema, SettingsSchema } from "../schemas";
import type { Card, CardSet, Settings } from "../types";

/** A value with the time it was last changed (0 = never changed on any synced device). */
export interface Stamped<T> {
  value: T;
  updatedAt: number;
}

/** Everything that syncs: one device's full state, or the Drive file without its envelope. */
export interface SyncSnapshot {
  cards: Record<string, Card>;
  sets: Record<string, CardSet>;
  settings: Stamped<Settings>;
  geminiKey: Stamped<string | null>;
}

/** The JSON file stored in Drive `appDataFolder`. */
export interface SyncFile extends SyncSnapshot {
  version: 1;
  writtenAt: number;
}

/** The newest Drive file `version` this build can read; a larger one means a newer build wrote it. */
// Bump together with the `version: z.literal(1)` schema and the written `version: 1` literals (sync.ts, backup.ts).
export const SUPPORTED_SYNC_VERSION = 1;

export type SyncErrorKind = "signed-out" | "reauth" | "offline" | "drive-error" | "bad-file" | "too-new";

export interface SyncMeta {
  fileId: string | null;
  /** Settings and key stamps as of the last successful merge (used to detect local changes). */
  lastSynced: { settings: Stamped<Settings>; geminiKey: Stamped<string | null> } | null;
  lastSyncAt: number | null;
  lastError: SyncErrorKind | null;
}

export const SYNC_META_KEY = "sync:meta:v1";

const StampedSettingsSchema = z.object({ value: SettingsSchema, updatedAt: z.number() });
const StampedKeySchema = z.object({ value: z.string().nullable(), updatedAt: z.number() });

/** Record keys must equal the ids they hold, or merge and apply would disagree on identity. */
function keysMatchIds(map: Record<string, { id: string }>): boolean {
  return Object.entries(map).every(([key, item]) => key === item.id);
}

export const SyncFileSchema: z.ZodType<SyncFile> = z.object({
  version: z.literal(1),
  writtenAt: z.number(),
  cards: z.record(z.string(), CardSchema).refine(keysMatchIds, "card key does not match id"),
  sets: z.record(z.string(), CardSetSchema).refine(keysMatchIds, "set key does not match id"),
  settings: StampedSettingsSchema,
  geminiKey: StampedKeySchema,
});

export const SyncErrorKindSchema = z.enum(["signed-out", "reauth", "offline", "drive-error", "bad-file", "too-new"]);

export const SyncMetaSchema: z.ZodType<SyncMeta> = z.object({
  fileId: z.string().min(1).nullable(),
  lastSynced: z.object({ settings: StampedSettingsSchema, geminiKey: StampedKeySchema }).nullable(),
  lastSyncAt: z.number().nullable(),
  lastError: SyncErrorKindSchema.nullable(),
});

export const EMPTY_SYNC_META: SyncMeta = { fileId: null, lastSynced: null, lastSyncAt: null, lastError: null };

export const EMPTY_SNAPSHOT: SyncSnapshot = {
  cards: {},
  sets: {},
  settings: { value: DEFAULT_SETTINGS, updatedAt: 0 },
  geminiKey: { value: null, updatedAt: 0 },
};
