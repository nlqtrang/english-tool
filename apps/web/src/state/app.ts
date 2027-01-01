import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import { z } from "zod";
import {
  DEFAULT_SETTINGS,
  createRepository,
  type Card,
  type CardRepository,
  type CardSet,
  type KeyValueStore,
  type LookupDeps,
  type Settings,
} from "@english-tool/core";
import { idbStore } from "../storage/idb";
import { WRITE_LOCK, openTabChannel, withLock } from "../sync/tabs";

export const GEMINI_KEY = "secret:geminiKey";

/** Where a data change came from: this tab, or another tab of the app. */
export type DataChangeSource = "local" | "remote";

export interface App {
  /**
   * Every write takes the cross-tab write lock and tells every tab (this one included) that
   * data changed. Do not call its writes inside `withWriteLock` (the lock is not reentrant).
   */
  repo: CardRepository;
  kv: KeyValueStore;
  lookupDeps: LookupDeps;
  now: () => number;
  /** Call after every local mutation (schedules a sync and refreshes every tab). */
  changed(): void;
  /** Local mutations reported through `changed()` (the sync runner listens here). */
  subscribe(fn: () => void): () => void;
  /**
   * Any data change that should refresh what is shown: `changed()`, a repository write in
   * this tab (sync and enrichment included), or a change in another tab.
   */
  subscribeData(fn: (source: DataChangeSource) => void): () => void;
  /** Runs `fn` holding the cross-tab write lock. Inside it, write through `repoInLock` only. */
  withWriteLock<T>(fn: () => Promise<T>): Promise<T>;
  /** The repository without the lock, for code that already holds `withWriteLock`. Writes still notify. */
  repoInLock: CardRepository;
  /** Read-modify-write of settings under the write lock, then `changed()`. */
  updateSettings(patch: Partial<Settings>): Promise<void>;
}

const DATA_CHANNEL = "english-tool:data";
const DataMessageSchema = z.object({ type: z.literal("data-changed") });
type DataMessage = z.infer<typeof DataMessageSchema>;

/** Calls `onWrite` after each successful write of `base`. */
function notifyingRepo(base: CardRepository, onWrite: () => void): CardRepository {
  const after =
    <A extends unknown[]>(write: (...args: A) => Promise<void>) =>
    async (...args: A): Promise<void> => {
      await write(...args);
      onWrite();
    };
  return {
    ...base,
    put: after(base.put),
    putMany: after(base.putMany),
    putSet: after(base.putSet),
    putSets: after(base.putSets),
    putSettings: after(base.putSettings),
  };
}

/** Each write of `inner` runs under the cross-tab write lock. */
function lockedRepo(inner: CardRepository): CardRepository {
  const locked =
    <A extends unknown[]>(write: (...args: A) => Promise<void>) =>
    (...args: A): Promise<void> =>
      withLock(WRITE_LOCK, () => write(...args));
  return {
    ...inner,
    put: locked(inner.put),
    putMany: locked(inner.putMany),
    putSet: locked(inner.putSet),
    putSets: locked(inner.putSets),
    putSettings: locked(inner.putSettings),
  };
}

export async function createApp(): Promise<App> {
  const kv = idbStore("english-tool");
  const localListeners = new Set<() => void>();
  const dataListeners = new Set<(source: DataChangeSource) => void>();
  const channel = openTabChannel<DataMessage>(DATA_CHANNEL, DataMessageSchema);

  const emitData = (source: DataChangeSource): void => {
    for (const fn of [...dataListeners]) fn(source);
  };

  // Writes come in bursts (a sync apply writes cards, sets and settings): one signal per burst.
  let pending = false;
  const dataChanged = (): void => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      emitData("local");
      channel.post({ type: "data-changed" });
    });
  };
  channel.subscribe(() => emitData("remote"));

  const repoInLock = notifyingRepo(createRepository(kv), dataChanged);
  const repo = lockedRepo(repoInLock);
  const withWriteLock = <T>(fn: () => Promise<T>): Promise<T> => withLock(WRITE_LOCK, fn);

  const changed = (): void => {
    for (const fn of [...localListeners]) fn();
    dataChanged();
  };

  return {
    repo,
    kv,
    lookupDeps: {
      fetchFn: fetch.bind(globalThis),
      getApiKey: async () => (await kv.get<string>(GEMINI_KEY)) ?? null,
      cache: kv,
    },
    now: () => Date.now(),
    changed,
    subscribe(fn) {
      localListeners.add(fn);
      return () => {
        localListeners.delete(fn);
      };
    },
    subscribeData(fn) {
      dataListeners.add(fn);
      return () => {
        dataListeners.delete(fn);
      };
    },
    withWriteLock,
    repoInLock,
    async updateSettings(patch) {
      await withWriteLock(async () => {
        const current = await repoInLock.getSettings();
        await repoInLock.putSettings({ ...current, ...patch });
      });
      changed();
    },
  };
}

export const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error("AppContext missing");
  return app;
}

export interface AppData {
  cards: Card[];
  sets: CardSet[];
  settings: Settings;
  geminiKey: string | null;
  /** False until the first read has finished; until then the fields above are empty defaults. */
  ready: boolean;
  /** The last read's error (null once a read succeeds); the fields above keep the last good data. */
  error: Error | null;
}

const EMPTY_DATA: AppData = { cards: [], sets: [], settings: DEFAULT_SETTINGS, geminiKey: null, ready: false, error: null };

/** Reads all data, then re-reads after any data change in this tab or another one. */
export function useData(): AppData {
  const app = useApp();
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  useEffect(() => app.subscribeData(() => setTick((n) => n + 1)), [app]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [cards, sets, settings, geminiKey] = await Promise.all([
          app.repo.all(),
          app.repo.allSets(),
          app.repo.getSettings(),
          app.kv.get<unknown>(GEMINI_KEY),
        ]);
        if (cancelled) return;
        setData({
          cards,
          sets,
          settings,
          geminiKey: typeof geminiKey === "string" ? geminiKey : null,
          ready: true,
          error: null,
        });
      } catch (e) {
        if (cancelled) return;
        const error = e instanceof Error ? e : new Error("Could not read local data");
        setData((prev) => ({ ...prev, error }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [app, tick]);
  return data;
}
