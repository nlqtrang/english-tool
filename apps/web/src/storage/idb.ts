import type { KeyValueStore } from "@english-tool/core";

const STORE = "kv";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

/** Minimal KeyValueStore over one IndexedDB object store "kv"; values are structured-cloned. */
export function idbStore(dbName: string): KeyValueStore {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    dbPromise ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    });
    return dbPromise;
  };

  return {
    async get<T>(key: string): Promise<T | undefined> {
      const db = await open();
      const value: unknown = await request(db.transaction(STORE, "readonly").objectStore(STORE).get(key));
      // Values were written by this app; callers validate shapes they care about.
      return value as T | undefined;
    },
    async set<T>(key: string, value: T): Promise<void> {
      const db = await open();
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      await done(tx);
    },
    async remove(key: string): Promise<void> {
      const db = await open();
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(key);
      await done(tx);
    },
  };
}
