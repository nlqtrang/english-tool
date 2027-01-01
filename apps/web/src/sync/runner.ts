import { useEffect, useState } from "preact/hooks";
import { z } from "zod";
import {
  AuthError,
  SYNC_META_KEY,
  SyncErrorKindSchema,
  backfillExtras,
  canonicalJson,
  createDriveClient,
  enrichAllPending,
  readSyncMeta,
  syncOnce,
  type AuthClient,
  type LocalSide,
  type SyncErrorKind,
  type SyncResult,
} from "@english-tool/core";
import { GEMINI_KEY, type App, type DataChangeSource } from "../state/app";
import { ENRICH_LOCK, SYNC_LOCK, openTabChannel, tryLock, withLock } from "./tabs";

export type SyncStatus =
  | { state: "signed-out" }
  | { state: "syncing" }
  | { state: "ok"; at: number }
  | { state: "error"; error: SyncErrorKind };

export interface SyncRunner {
  syncNow(): Promise<void>;
  status(): SyncStatus;
  subscribe(fn: (s: SyncStatus) => void): () => void;
  signOut(): Promise<void>;
}

/** The background owner calls `start()` once, after any OAuth redirect has been completed. */
export interface StartableSyncRunner extends SyncRunner {
  start(): Promise<void>;
}

const DEBOUNCE_MS = 5_000;
/** Switching back to the tab syncs at most this often. */
const VISIBLE_MIN_INTERVAL_MS = 30_000;
const SIGNED_OUT: SyncStatus = { state: "signed-out" };

/** The tab that runs a sync shares its status with the others (they do not sync meanwhile). */
const SYNC_CHANNEL = "english-tool:sync";
const SyncStatusSchema: z.ZodType<SyncStatus> = z.discriminatedUnion("state", [
  z.object({ state: z.literal("signed-out") }),
  z.object({ state: z.literal("syncing") }),
  z.object({ state: z.literal("ok"), at: z.number() }),
  z.object({ state: z.literal("error"), error: SyncErrorKindSchema }),
]);
const SyncMessageSchema = z.object({ type: z.literal("sync-status"), status: SyncStatusSchema });
type SyncMessage = z.infer<typeof SyncMessageSchema>;

const noop = () => undefined;

export function createSyncRunner(app: App, auth: AuthClient): StartableSyncRunner {
  const listeners = new Set<(s: SyncStatus) => void>();
  let current: SyncStatus = SIGNED_OUT;
  /** Signed in and not stopped by reauth / signed-out: triggers may schedule syncs. */
  let active = false;
  /** Bumped by signOut(): work started under an older generation is ignored. */
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The queued or running sync loop (one at a time). */
  let syncTask: Promise<void> | null = null;
  /** The syncOnce call currently running, awaited by signOut(). */
  let running: Promise<SyncResult> | null = null;
  let rerun = false;
  let lastFinishedAt = 0;
  let enrichQueued = false;
  /** True while the runner itself calls app.changed(), so that it is not taken as a local edit. */
  let ownChange = false;
  /** True while this tab holds the cross-tab sync lock. */
  let holdingSyncLock = false;
  /** Sign-outs in flight here: another tab's ok / syncing must not re-activate this runner. */
  let signingOut = 0;
  /** A watch on another tab's sync is queued (see watchOtherSync). */
  let watching = false;
  /** True during the watch's short hold of the sync lock. */
  let watchHolding = false;
  /** A sync here was skipped because the watch held the lock, or the watch asks for one. */
  let syncAfterWatch = false;
  const channel = openTabChannel<SyncMessage>(SYNC_CHANNEL, SyncMessageSchema);

  // Sync and enrichment both write cards; they run one after the other, never together.
  let tail: Promise<void> = Promise.resolve();
  function exclusive(fn: () => Promise<void>): Promise<void> {
    const p = tail.then(fn);
    tail = p.catch(noop);
    return p;
  }

  function setStatus(s: SyncStatus): void {
    current = s;
    for (const fn of [...listeners]) fn(s);
  }

  /** A status every tab shows: set here and sent to the other tabs. */
  function publish(s: SyncStatus): void {
    setStatus(s);
    channel.post({ type: "sync-status", status: s });
  }

  function clearTimer(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  // syncOnce applies under `app.withWriteLock` (passed as its lock), so it writes unlocked.
  const local: LocalSide = {
    repo: app.repoInLock,
    getGeminiKey: async () => {
      const v = await app.kv.get<unknown>(GEMINI_KEY);
      return typeof v === "string" ? v : null;
    },
    setGeminiKey: async (k) => {
      if (k === null) await app.kv.remove(GEMINI_KEY);
      else await app.kv.set(GEMINI_KEY, k);
    },
  };

  /** Settings and key as one comparable string; stays inside this module. */
  async function settingsFingerprint(): Promise<string> {
    return canonicalJson([await app.repo.getSettings(), await local.getGeminiKey()]);
  }

  function notifyOwnChange(): void {
    ownChange = true;
    try {
      app.changed();
    } finally {
      ownChange = false;
    }
  }

  function enrichSoon(): void {
    if (enrichQueued) return;
    enrichQueued = true;
    void exclusive(async () => {
      enrichQueued = false;
      await enrichAndBackfill(app);
    });
  }

  function stop(): void {
    active = false;
    rerun = false;
    clearTimer();
  }

  /**
   * Runs the sync loop holding the cross-tab sync lock for the whole run. When another tab
   * holds it, this tab does not sync: that tab's status reaches this one via the channel,
   * its writes refresh this tab's data, and it reruns for changes made here meanwhile.
   */
  async function syncLoopLocked(gen: number): Promise<void> {
    const result = await tryLock(SYNC_LOCK, async () => {
      holdingSyncLock = true;
      try {
        await syncLoop(gen);
      } finally {
        holdingSyncLock = false;
      }
    });
    if (!result.acquired) {
      rerun = false;
      if (watchHolding) syncAfterWatch = true; // only our own short check held it
    }
  }

  async function syncLoop(gen: number): Promise<void> {
    do {
      if (gen !== generation || !active) return;
      rerun = false;
      publish({ state: "syncing" });
      // A sign-out during this sync makes further token requests fail instead of refreshing.
      const drive = createDriveClient(fetch.bind(globalThis), (force) =>
        gen === generation ? auth.getAccessToken(force) : Promise.reject(new AuthError("signed-out", "Signed out")),
      );
      const before = await settingsFingerprint();
      // signOut() may have run during the await above; it found no running sync to wait
      // for, so this sync must not start (its meta write would outlive the sign-out).
      // From here to `running = run` nothing awaits.
      if (gen !== generation) return;
      const run = syncOnce({ local, kv: app.kv, drive, now: app.now, lock: app.withWriteLock });
      running = run;
      const result = await run;
      running = null;
      if (gen !== generation) return; // signed out meanwhile; signOut() sets the status
      lastFinishedAt = app.now();

      if (result.ok) {
        publish({ state: "ok", at: lastFinishedAt });
        const settingsChanged = before !== (await settingsFingerprint());
        if (result.cardsChanged > 0 || settingsChanged) notifyOwnChange();
        if (result.cardsChanged > 0) enrichSoon();
        continue;
      }

      switch (result.error) {
        case "signed-out":
          stop();
          publish(SIGNED_OUT);
          return;
        case "reauth":
          // No retries until the user signs in again (Review Focus #3).
          stop();
          publish({ state: "error", error: "reauth" });
          return;
        case "offline":
          // Wait for the `online` / `visibilitychange` events instead of retrying.
          rerun = false;
          publish({ state: "error", error: "offline" });
          return;
        case "drive-error":
        case "bad-file":
          // The next change, manual sync, or visibility trigger tries again.
          rerun = false;
          publish({ state: "error", error: result.error });
          return;
      }
    } while (rerun);
  }

  function requestSync(): Promise<void> {
    if (!active) return Promise.resolve();
    if (syncTask) {
      rerun = true;
      return syncTask;
    }
    const gen = generation;
    const task = exclusive(() =>
      syncLoopLocked(gen).catch(() => {
        // Only local storage reads can throw here (syncOnce never throws).
        running = null;
        if (gen === generation) publish({ state: "error", error: "drive-error" });
      }),
    ).finally(() => {
      syncTask = null;
      if (rerun && active && gen === generation) void requestSync();
    });
    syncTask = task;
    return task;
  }

  function onLocalChange(): void {
    if (ownChange || !active) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = undefined;
      void requestSync();
    }, DEBOUNCE_MS);
  }

  function onVisibility(): void {
    if (document.visibilityState !== "visible") return;
    if (app.now() - lastFinishedAt < VISIBLE_MIN_INTERVAL_MS && current.state === "ok") return;
    void requestSync();
  }

  function onOnline(): void {
    void requestSync();
  }

  /** Another tab wrote while this one syncs: sync again so that change is not missed. */
  function onDataChange(source: DataChangeSource): void {
    if (source === "remote" && holdingSyncLock) rerun = true;
  }

  /** Show a status that another tab's sync produced; its writes already refresh this tab's data. */
  function applyOtherStatus(s: SyncStatus): void {
    if (s.state === "signed-out" || (s.state === "error" && (s.error === "reauth" || s.error === "signed-out"))) {
      stop();
    } else if (s.state === "ok" || s.state === "syncing") {
      if (signingOut > 0) return; // this tab's sign-out wins
      if (s.state === "ok") {
        lastFinishedAt = s.at;
        active = true; // signed in (maybe in that tab): this tab's triggers may sync again
      }
    }
    setStatus(s);
  }

  /**
   * Another tab is syncing. Wait for the sync lock; if this tab still shows "syncing" once it
   * is free, that tab ended without a final status (closed or crashed mid-sync), so show the
   * last result from the sync meta instead. The lock is held only for that check.
   */
  function watchOtherSync(): void {
    if (watching) return;
    watching = true;
    void withLock(SYNC_LOCK, async () => {
      watchHolding = true;
      try {
        // A sign-out here in the meantime decides the status instead.
        if (current.state !== "syncing" || signingOut > 0) return;
        const { lastSyncAt, lastError } = await readSyncMeta(app.kv);
        if (current.state !== "syncing" || signingOut > 0) return;
        if (lastError !== null) applyOtherStatus(lastError === "signed-out" ? SIGNED_OUT : { state: "error", error: lastError });
        else if (lastSyncAt !== null) applyOtherStatus({ state: "ok", at: lastSyncAt });
        else if (await auth.isSignedIn()) {
          // It died during the very first sync: there is no result to show, so sync here.
          active = true;
          syncAfterWatch = true;
        } else setStatus(SIGNED_OUT);
      } finally {
        watchHolding = false;
      }
    })
      .catch(noop)
      .finally(() => {
        watching = false;
        if (syncAfterWatch) {
          syncAfterWatch = false;
          void requestSync();
        }
      });
  }

  function onSyncMessage(msg: SyncMessage): void {
    applyOtherStatus(msg.status);
    if (msg.status.state === "syncing" && signingOut === 0) watchOtherSync();
  }

  app.subscribe(onLocalChange);
  app.subscribeData(onDataChange);
  channel.subscribe(onSyncMessage);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", onOnline);

  return {
    async start() {
      const gen = generation;
      // Only lastSyncAt / lastError leave the meta (it also holds the Gemini key).
      const { lastSyncAt, lastError } = await readSyncMeta(app.kv);
      const signedIn = await auth.isSignedIn();
      if (gen !== generation) return;
      if (!signedIn) {
        setStatus(lastError === "reauth" ? { state: "error", error: "reauth" } : SIGNED_OUT);
        enrichSoon();
        return;
      }
      active = true;
      if (lastSyncAt !== null) setStatus({ state: "ok", at: lastSyncAt });
      void requestSync();
      enrichSoon();
    },

    async syncNow() {
      if (!active && (await auth.isSignedIn())) active = true; // manual retry after reauth/drive 401
      await requestSync();
    },

    status: () => current,

    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },

    async signOut() {
      generation++;
      signingOut++;
      stop();
      try {
        // Let a running sync settle first: a token refresh finishing after sign-out
        // would otherwise write tokens back. The sync lock also waits for another tab's sync.
        if (running) await running.catch(noop);
        await withLock(SYNC_LOCK, async () => {
          await auth.signOut();
          // A different account may sign in next: start over as a fresh device (local cards stay).
          await app.kv.remove(SYNC_META_KEY);
          if (await auth.isSignedIn()) await auth.signOut();
        });
      } finally {
        stop(); // nothing that arrived meanwhile may leave this tab active
        publish(SIGNED_OUT);
        signingOut--;
      }
    },
  };
}

/** The enrichment run in progress in this tab, and whether another one was asked for meanwhile. */
let enrichTask: Promise<void> | null = null;
let enrichAgain = false;

/** One run: pending enrichment, then the extras backfill, under the cross-tab enrich lock. */
async function enrichAndBackfillOnce(app: App): Promise<void> {
  const { fetchFn, getApiKey } = app.lookupDeps;
  const deps = { fetchFn, getApiKey, now: app.now, lock: app.withWriteLock };
  try {
    // One tab at a time; if another tab is enriching, it covers these cards.
    const result = await tryLock(ENRICH_LOCK, async () => {
      let written = 0;
      try {
        written += await enrichAllPending(app.repoInLock, deps);
      } catch {
        // Lookup/storage trouble; the next run retries. The backfill still gets its turn.
      }
      try {
        written += await backfillExtras(app.repoInLock, deps);
      } catch {
        // Same: the next run retries.
      }
      return written;
    });
    // Written cards are a local change: the runner's debounce picks them up for sync. Each
    // write through repoInLock has already refreshed every tab's data.
    if (result.acquired && result.value > 0) app.changed();
  } catch {
    // The lock itself failed; the next run retries.
  }
}

/**
 * Fill pending cards with Gemini, then backfill extras of old cards (both capped per run,
 * both need a Gemini key, both stop on quota). Runs after each sync and at start; the Add
 * page calls it after a save. A call while a run is in progress in this tab queues one more
 * run and returns the in-progress promise. Never rejects.
 */
export function enrichAndBackfill(app: App): Promise<void> {
  if (enrichTask) {
    enrichAgain = true;
    return enrichTask;
  }
  const task = (async () => {
    do {
      enrichAgain = false;
      await enrichAndBackfillOnce(app);
    } while (enrichAgain);
  })().finally(() => {
    enrichTask = null;
  });
  enrichTask = task;
  return task;
}

// The runner is created by startBackground(), after the first render; components read it here.
let activeRunner: SyncRunner | null = null;
let unsubscribeActive: (() => void) | null = null;
const hookListeners = new Set<(s: SyncStatus) => void>();

export function setActiveSyncRunner(runner: SyncRunner): void {
  unsubscribeActive?.();
  activeRunner = runner;
  unsubscribeActive = runner.subscribe((s) => {
    for (const fn of [...hookListeners]) fn(s);
  });
  for (const fn of [...hookListeners]) fn(runner.status());
}

export function getSyncRunner(): SyncRunner | null {
  return activeRunner;
}

export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>(() => activeRunner?.status() ?? SIGNED_OUT);
  useEffect(() => {
    hookListeners.add(setStatus);
    if (activeRunner) setStatus(activeRunner.status());
    return () => {
      hookListeners.delete(setStatus);
    };
  }, []);
  return status;
}

/** Re-renders every `ms` so relative times stay current. */
export function useNow(ms: number, now: () => number): number {
  const [t, setT] = useState(now);
  useEffect(() => {
    setT(now());
    const id = setInterval(() => setT(now()), ms);
    return () => clearInterval(id);
  }, [ms, now]);
  return t;
}

export function relativeTime(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "vừa xong";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.floor(h / 24)} ngày trước`;
}
