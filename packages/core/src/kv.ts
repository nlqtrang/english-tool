export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

/** In-memory store (scripts, web app fallbacks). Values are structured-cloned. */
export function memoryStore(): KeyValueStore {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      const v = map.get(key);
      return v === undefined ? undefined : (structuredClone(v) as T);
    },
    async set<T>(key: string, value: T) {
      map.set(key, structuredClone(value));
    },
    async remove(key: string) {
      map.delete(key);
    },
  };
}
