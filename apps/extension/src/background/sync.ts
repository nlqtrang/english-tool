import {
  AuthError,
  SYNC_META_KEY,
  createDriveClient,
  readSyncMeta,
  syncOnce,
  type CardRepository,
  type KeyValueStore,
  type LocalSide,
  type SyncResult,
} from "@english-tool/core";
import type { AuthStatus } from "../messages";
import { authClient, signIn } from "./auth";
import type { Lock } from "./lock";
import { getGeminiKey, setGeminiKey } from "./storage";

/** Re-created on every local change, so a burst of changes pushes once, 30 s after the last. */
export const SYNC_PUSH_ALARM = "sync-push";
const PUSH_DELAY_MINUTES = 0.5;
/** Picks up changes made on other devices. */
export const SYNC_PULL_ALARM = "sync-pull";
const PULL_PERIOD_MINUTES = 15;

export interface SyncServiceDeps {
  repo: CardRepository;
  kv: KeyValueStore;
  /** The router's card lock: a sync's local apply never interleaves with router writes. */
  lock: Lock;
  /** After a sync wrote cards or brought in a Gemini key (starts enrichment). */
  onSynced: () => void;
}

export interface SyncService {
  /** Debounced push after a local change (no-op while signed out or waiting for re-sign-in). */
  scheduleSync(): Promise<void>;
  /** Alarm / startup trigger; skipped while signed out or waiting for re-sign-in. */
  syncAuto(): Promise<void>;
  /** Creates the periodic pull alarm if it is missing (call on every worker start). */
  ensurePullAlarm(): Promise<void>;
  status(): Promise<AuthStatus>;
  signIn(): Promise<AuthStatus>;
  signOut(): Promise<AuthStatus>;
  syncNow(): Promise<AuthStatus>;
}

const noop = (): void => undefined;

/**
 * Drive sync for the service worker. The in-memory fields below only coordinate work
 * inside one worker lifetime (a restarted worker has nothing running); everything that
 * must persist (tokens, sync meta, alarms) lives in storage or the alarms API.
 */
export function createSyncService(deps: SyncServiceDeps): SyncService {
  const { repo, kv, lock } = deps;
  /** Bumped by sign-in / sign-out: a sync started under an older generation stops and is ignored. */
  let generation = 0;
  /** The running sync loop; at most one at a time. */
  let task: Promise<void> | null = null;
  /** A trigger arrived while a sync was running: run once more when it finishes. */
  let rerun = false;
  /** >0 while sign-in / sign-out rewrites tokens and meta: no sync may start. */
  let paused = 0;
  /** A sign-out in progress; a sync-now it interrupted reports the status after it. */
  let signingOut: Promise<void> | null = null;

  const local: LocalSide = {
    repo,
    getGeminiKey,
    setGeminiKey: (k) => setGeminiKey(k ?? ""),
  };

  /** Signed in and not stopped by reauth (Review Focus #3: no retry loop until re-sign-in). */
  async function autoAllowed(): Promise<boolean> {
    if (!(await authClient(kv).isSignedIn())) return false;
    return (await readSyncMeta(kv)).lastError !== "reauth";
  }

  async function loop(gen: number, manual: boolean): Promise<void> {
    let first = true;
    do {
      rerun = false;
      if (gen !== generation || paused > 0) return;
      const allowed = first && manual ? await authClient(kv).isSignedIn() : await autoAllowed();
      first = false;
      if (!allowed) return;
      const keyBefore = await getGeminiKey();
      // Sign-in / sign-out may have started during the awaits above. From this check to
      // syncOnce starting nothing awaits, so a sign-out always finds this sync in `task`.
      if (gen !== generation || paused > 0) return;
      const auth = authClient(kv);
      // After a sign-out, further token requests from this sync fail instead of refreshing.
      const drive = createDriveClient(fetch.bind(globalThis), (force) =>
        gen === generation ? auth.getAccessToken(force) : Promise.reject(new AuthError("signed-out", "Signed out")),
      );
      const result: SyncResult = await syncOnce({ local, kv, drive, now: Date.now, lock });
      if (gen !== generation) return;
      if (!result.ok) {
        // reauth / signed-out: autoAllowed() now blocks automatic syncs. offline /
        // drive-error / bad-file / too-new: the next change, pull alarm or manual sync retries.
        console.error(`[english-tool] sync failed: ${result.error}`);
        return;
      }
      if (result.cardsChanged > 0 || (await getGeminiKey()) !== keyBefore) deps.onSynced();
    } while (rerun);
  }

  function requestSync(manual: boolean): Promise<void> {
    if (paused > 0) return Promise.resolve();
    if (task) {
      rerun = true;
      return task;
    }
    const gen = generation;
    const p: Promise<void> = loop(gen, manual)
      .catch(() => {
        // Only local storage reads can throw here (syncOnce never throws).
        console.error("[english-tool] sync failed: storage");
      })
      .finally(() => {
        if (task === p) task = null;
      });
    task = p;
    return p;
  }

  /** Stops any running sync (it ends at its next generation check) and waits for it. */
  async function haltSyncs(): Promise<void> {
    generation++;
    rerun = false;
    if (task) await task.catch(noop);
  }

  async function status(): Promise<AuthStatus> {
    const signedIn = await authClient(kv).isSignedIn();
    // Only these two fields leave the meta: it also holds the Gemini key.
    const { lastSyncAt, lastError } = await readSyncMeta(kv);
    // Tokens are removed when the Worker says reauth: still show "Cần đăng nhập lại".
    return { signedIn, lastSyncAt, lastError: signedIn || lastError === "reauth" ? lastError : null };
  }

  return {
    async scheduleSync() {
      if (!(await autoAllowed())) return;
      await browser.alarms.create(SYNC_PUSH_ALARM, { delayInMinutes: PUSH_DELAY_MINUTES });
    },

    syncAuto: () => requestSync(false),

    async ensurePullAlarm() {
      if (!(await browser.alarms.get(SYNC_PULL_ALARM))) {
        await browser.alarms.create(SYNC_PULL_ALARM, { periodInMinutes: PULL_PERIOD_MINUTES });
      }
    },

    status,

    async signIn() {
      let ok = false;
      let pausedHere = false;
      try {
        // Syncs keep running while the auth window is open; they stop only for the token
        // and meta rewrite below.
        ok = await signIn(authClient(kv), async () => {
          paused++;
          pausedHere = true;
          await haltSyncs();
        });
        if (ok) {
          // A re-sign-in keeps the merge baseline (lastSynced), so local settings/key changes
          // still win; the cached file id is dropped in case the account changed, and so is
          // the previous session's error. An explicit sign-out already removed the whole
          // meta (fresh device).
          const meta = await readSyncMeta(kv);
          await kv.set(SYNC_META_KEY, { ...meta, fileId: null, lastError: null });
        }
      } catch {
        ok = false;
        console.error("[english-tool] sign-in failed");
      } finally {
        if (pausedHere) paused--;
      }
      if (ok) await requestSync(true);
      return status();
    },

    async signOut() {
      paused++;
      const run = (async () => {
        await haltSyncs();
        await browser.alarms.clear(SYNC_PUSH_ALARM);
        const auth = authClient(kv);
        await auth.signOut();
        // A different account may sign in next: start over as a fresh device (local cards stay).
        await kv.remove(SYNC_META_KEY);
        if (await auth.isSignedIn()) await auth.signOut();
      })();
      signingOut = run;
      try {
        await run;
      } finally {
        if (signingOut === run) signingOut = null;
        paused--;
      }
      return status();
    },

    async syncNow() {
      await requestSync(true);
      if (signingOut) await signingOut.catch(noop);
      return status();
    },
  };
}
