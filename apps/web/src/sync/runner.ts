import { useEffect, useState } from "preact/hooks";
import {
  AuthError,
  SYNC_META_KEY,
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
import { GEMINI_KEY, type App } from "../state/app";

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

  function clearTimer(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  const local: LocalSide = {
    repo: app.repo,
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
      try {
        // No lock: this whole run already holds `exclusive` (passing it would deadlock).
        const { fetchFn, getApiKey } = app.lookupDeps;
        const done = await enrichAllPending(app.repo, { fetchFn, getApiKey, now: app.now });
        // Enriched cards are a local change: the debounce below picks them up for sync.
        if (done > 0) app.changed();
      } catch {
        // Lookup/storage trouble; the next run retries.
      }
    });
  }

  function stop(): void {
    active = false;
    rerun = false;
    clearTimer();
  }

  async function syncLoop(gen: number): Promise<void> {
    do {
      if (gen !== generation || !active) return;
      rerun = false;
      setStatus({ state: "syncing" });
      // A sign-out during this sync makes further token requests fail instead of refreshing.
      const drive = createDriveClient(fetch.bind(globalThis), (force) =>
        gen === generation ? auth.getAccessToken(force) : Promise.reject(new AuthError("signed-out", "Signed out")),
      );
      const before = await settingsFingerprint();
      // signOut() may have run during the await above; it found no running sync to wait
      // for, so this sync must not start (its meta write would outlive the sign-out).
      // From here to `running = run` nothing awaits.
      if (gen !== generation) return;
      const run = syncOnce({ local, kv: app.kv, drive, now: app.now });
      running = run;
      const result = await run;
      running = null;
      if (gen !== generation) return; // signed out meanwhile; signOut() sets the status
      lastFinishedAt = app.now();

      if (result.ok) {
        setStatus({ state: "ok", at: lastFinishedAt });
        const settingsChanged = before !== (await settingsFingerprint());
        if (result.cardsChanged > 0 || settingsChanged) notifyOwnChange();
        if (result.cardsChanged > 0) enrichSoon();
        continue;
      }

      switch (result.error) {
        case "signed-out":
          stop();
          setStatus(SIGNED_OUT);
          return;
        case "reauth":
          // No retries until the user signs in again (Review Focus #3).
          stop();
          setStatus({ state: "error", error: "reauth" });
          return;
        case "offline":
          // Wait for the `online` / `visibilitychange` events instead of retrying.
          rerun = false;
          setStatus({ state: "error", error: "offline" });
          return;
        case "drive-error":
        case "bad-file":
          // The next change, manual sync, or visibility trigger tries again.
          rerun = false;
          setStatus({ state: "error", error: result.error });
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
      syncLoop(gen).catch(() => {
        // Only local storage reads can throw here (syncOnce never throws).
        running = null;
        if (gen === generation) setStatus({ state: "error", error: "drive-error" });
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

  app.subscribe(onLocalChange);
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
      stop();
      try {
        // Let a running sync settle first: a token refresh finishing after sign-out
        // would otherwise write tokens back.
        if (running) await running.catch(noop);
        await auth.signOut();
        // A different account may sign in next: start over as a fresh device (local cards stay).
        await app.kv.remove(SYNC_META_KEY);
        if (await auth.isSignedIn()) await auth.signOut();
      } finally {
        setStatus(SIGNED_OUT);
      }
    },
  };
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
