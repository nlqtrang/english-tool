import { z } from "zod";
import { DRIVE_FILE_NAME } from "../auth/config";
import { isAuthError } from "../auth/errors";
import type { KeyValueStore } from "../kv";
import { canonicalJson } from "./canonical";
import { isDriveError, type DriveClient, type DriveFileRef } from "./drive";
import { applyLocal, readLocal, type LocalSide } from "./local";
import { mergeSnapshots } from "./merge";
import {
  EMPTY_SNAPSHOT,
  EMPTY_SYNC_META,
  SUPPORTED_SYNC_VERSION,
  SYNC_META_KEY,
  SyncFileSchema,
  SyncMetaSchema,
  type SyncErrorKind,
  type SyncFile,
  type SyncMeta,
  type SyncSnapshot,
} from "./types";

export interface SyncDeps {
  local: LocalSide;
  kv: KeyValueStore;
  drive: DriveClient;
  now: () => number;
  /**
   * Serializes the local apply (read current cards, merge, write) with the caller's other
   * card writes. Without one, the apply runs directly.
   */
  lock?: <T>(fn: () => Promise<T>) => Promise<T>;
}

export type SyncResult = { ok: true; cardsChanged: number; pushed: boolean } | { ok: false; error: SyncErrorKind };

/** Another device may write between our pull and push; then merge once more. */
const MAX_ROUNDS = 2;

/** The Drive file exists but is not a valid version-1 sync file. */
class BadFileError extends Error {
  constructor() {
    super("Drive sync file is not readable");
    this.name = "BadFileError";
  }
}

/** The Drive file was written by a newer build than this one can read. */
class TooNewFileError extends Error {
  constructor() {
    super("Drive sync file was saved by a newer version");
    this.name = "TooNewFileError";
  }
}

const VersionHeadSchema = z.object({ version: z.number().int() }).passthrough();

export async function readSyncMeta(kv: KeyValueStore): Promise<SyncMeta> {
  const parsed = SyncMetaSchema.safeParse(await kv.get<unknown>(SYNC_META_KEY));
  return parsed.success ? parsed.data : { ...EMPTY_SYNC_META };
}

interface Remote {
  id: string;
  /** null when the file was reached through the cached id only (no version known). */
  version: number | null;
  snapshot: SyncSnapshot;
}

function snapshotOf(file: SyncFile): SyncSnapshot {
  const { version: _version, writtenAt: _writtenAt, ...snapshot } = file;
  return snapshot;
}

/**
 * Locate and download the sync file; null when there is none. `find` runs every time
 * because it is the only call that returns the file's `version` (needed to detect a
 * concurrent write). The cached id covers a Drive listing that lags behind a fresh create.
 * Throws TooNewFileError when `version` is newer than supported, BadFileError when the content is not a valid sync file.
 */
async function pull(drive: DriveClient, cachedId: string | null): Promise<Remote | null> {
  const found = await drive.find(DRIVE_FILE_NAME);
  const ref = found ?? (cachedId ? { id: cachedId, version: null } : null);
  if (!ref) return null;
  let raw: unknown;
  try {
    raw = await drive.download(ref.id);
  } catch (e) {
    if (isDriveError(e) && e.kind === "not-found") return null;
    throw e;
  }
  const head = VersionHeadSchema.safeParse(raw);
  if (head.success && head.data.version > SUPPORTED_SYNC_VERSION) throw new TooNewFileError();
  const parsed = SyncFileSchema.safeParse(raw);
  if (!parsed.success) throw new BadFileError();
  return { id: ref.id, version: ref.version, snapshot: snapshotOf(parsed.data) };
}

/**
 * The device creating the file defines the settings: stamps still at 0 (never synced)
 * become `now`, so a fresh device syncing later takes them (its own stamps are 0). A
 * missing Gemini key stays at 0 so a key from any other device still wins the tie.
 */
function claimUnstamped(s: SyncSnapshot, now: number): SyncSnapshot {
  return {
    ...s,
    settings: s.settings.updatedAt === 0 ? { ...s.settings, updatedAt: now } : s.settings,
    geminiKey: s.geminiKey.updatedAt === 0 && s.geminiKey.value !== null ? { ...s.geminiKey, updatedAt: now } : s.geminiKey,
  };
}

/** True when another device wrote between our pull and push. */
async function wasRaced(drive: DriveClient, remote: Remote | null, pushed: DriveFileRef): Promise<boolean> {
  if (remote) return remote.version === null || pushed.version !== remote.version + 1;
  // We created the file: if another device created one at the same time, every device
  // settles on the one `find` returns and we merge into it.
  const canonical = await drive.find(DRIVE_FILE_NAME);
  return canonical !== null && canonical.id !== pushed.id;
}

interface MetaState {
  meta: SyncMeta;
}

async function saveMeta(kv: KeyValueStore, state: MetaState, patch: Partial<SyncMeta>): Promise<void> {
  state.meta = { ...state.meta, ...patch };
  await kv.set(SYNC_META_KEY, state.meta);
}

async function run(deps: SyncDeps, state: MetaState): Promise<{ cardsChanged: number; pushed: boolean }> {
  let cardsChanged = 0;
  let pushed = false;
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const remote = await pull(deps.drive, state.meta.fileId);
    const local = await readLocal(deps.local, state.meta, deps.now());
    const mergedRaw = mergeSnapshots(local, remote?.snapshot ?? EMPTY_SNAPSHOT);
    const merged = remote ? mergedRaw : claimUnstamped(mergedRaw, deps.now());
    const read = { settings: local.settings.value, geminiKey: local.geminiKey.value };
    const apply = () => applyLocal(deps.local, merged, read);
    cardsChanged += await (deps.lock ? deps.lock(apply) : apply());
    // The merged settings/key stamps are the new baseline even if the push below fails.
    // When applyLocal kept a value the user saved during this sync instead of the merged
    // one, recording the merged value is still right: the kept value differs from it, so the
    // next readLocal stamps it `now` and it wins. (Keeping the old baseline instead would
    // lose it on a never-synced device, where no baseline means stamp 0, and remote wins.)
    await saveMeta(deps.kv, state, {
      fileId: remote?.id ?? null,
      lastSynced: { settings: merged.settings, geminiKey: merged.geminiKey },
    });

    if (remote && canonicalJson(merged) === canonicalJson(remote.snapshot)) break;
    const file: SyncFile = { version: 1, writtenAt: deps.now(), ...merged };
    const body = JSON.stringify(file);
    const ref = remote ? await deps.drive.update(remote.id, body) : await deps.drive.create(DRIVE_FILE_NAME, body);
    pushed = true;
    await saveMeta(deps.kv, state, { fileId: ref.id });
    if (!(await wasRaced(deps.drive, remote, ref))) break;
  }
  return { cardsChanged, pushed };
}

function classify(e: unknown): SyncErrorKind {
  if (e instanceof BadFileError) return "bad-file";
  if (e instanceof TooNewFileError) return "too-new";
  if (isAuthError(e)) {
    if (e.kind === "signed-out" || e.kind === "reauth" || e.kind === "offline") return e.kind;
    return "drive-error";
  }
  if (isDriveError(e)) {
    if (e.kind === "unauthorized") return "reauth";
    if (e.kind === "offline") return "offline";
  }
  return "drive-error";
}

/**
 * Pull → merge → apply locally → push if the merged state differs from Drive. Never
 * throws. A bad Drive file stops the sync before anything is written locally or
 * remotely (only `lastError` is recorded).
 */
export async function syncOnce(deps: SyncDeps): Promise<SyncResult> {
  const state: MetaState = { meta: { ...EMPTY_SYNC_META } };
  let metaLoaded = false;
  try {
    state.meta = await readSyncMeta(deps.kv);
    metaLoaded = true;
    const { cardsChanged, pushed } = await run(deps, state);
    await saveMeta(deps.kv, state, { lastSyncAt: deps.now(), lastError: null });
    return { ok: true, cardsChanged, pushed };
  } catch (e) {
    const error = classify(e);
    if (metaLoaded) {
      try {
        await saveMeta(deps.kv, state, { lastError: error });
      } catch {
        // Storage failed as well; the result still reports the sync error.
      }
    }
    return { ok: false, error };
  }
}
