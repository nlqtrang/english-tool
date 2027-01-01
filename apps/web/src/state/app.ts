import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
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

export const GEMINI_KEY = "secret:geminiKey";

export interface App {
  repo: CardRepository;
  kv: KeyValueStore;
  lookupDeps: LookupDeps;
  now: () => number;
  /** Call after every local mutation. */
  changed(): void;
  subscribe(fn: () => void): () => void;
}

export async function createApp(): Promise<App> {
  const kv = idbStore("english-tool");
  const repo = createRepository(kv);
  const listeners = new Set<() => void>();
  return {
    repo,
    kv,
    lookupDeps: {
      fetchFn: fetch.bind(globalThis),
      getApiKey: async () => (await kv.get<string>(GEMINI_KEY)) ?? null,
      cache: kv,
    },
    now: () => Date.now(),
    changed() {
      for (const fn of [...listeners]) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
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
}

/** Starts with empty defaults until the first read finishes; re-reads after app.changed(). */
export function useData(): AppData {
  const app = useApp();
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<AppData>({ cards: [], sets: [], settings: DEFAULT_SETTINGS, geminiKey: null });
  useEffect(() => app.subscribe(() => setTick((n) => n + 1)), [app]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [cards, sets, settings, geminiKey] = await Promise.all([
        app.repo.all(),
        app.repo.allSets(),
        app.repo.getSettings(),
        app.kv.get<string>(GEMINI_KEY),
      ]);
      if (!cancelled) setData({ cards, sets, settings, geminiKey: geminiKey ?? null });
    })();
    return () => {
      cancelled = true;
    };
  }, [app, tick]);
  return data;
}
