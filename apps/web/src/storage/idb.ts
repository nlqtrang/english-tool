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

/** `db.transaction()` on a connection that was closed meanwhile throws this synchronously. */
function isClosedError(e: unknown): boolean {
  return e instanceof DOMException && e.name === "InvalidStateError";
}

/**
 * Minimal KeyValueStore over one IndexedDB object store "kv"; values are structured-cloned.
 * The connection is opened lazily and dropped when another tab upgrades the database
 * (`versionchange`) or the browser closes it; the next call reopens. A failed open is not
 * kept, so the next call tries again.
 */
export function idbStore(dbName: string): KeyValueStore {
  let dbPromise: Promise<IDBDatabase> | null = null;
  /** The connection `dbPromise` resolved to, once it has. */
  let connected: IDBDatabase | null = null;

  const forget = (db: IDBDatabase): void => {
    if (connected !== db) return;
    connected = null;
    dbPromise = null;
  };

  const open = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise;
    const p = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => {
        const db = req.result;
        // Another tab wants a newer version: let it proceed and reopen on next use.
        db.onversionchange = () => {
          db.close();
          forget(db);
        };
        db.onclose = () => forget(db);
        connected = db;
        resolve(db);
      };
      req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    });
    dbPromise = p;
    p.catch(() => {
      if (dbPromise === p) dbPromise = null;
    });
    return p;
  };

  /** Runs `fn` on an open connection; reopens once if it was closed under us. */
  async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
    const db = await open();
    try {
      return await fn(db);
    } catch (e) {
      if (!isClosedError(e)) throw e;
      forget(db);
      return fn(await open());
    }
  }

  return {
    async get<T>(key: string): Promise<T | undefined> {
      const value: unknown = await withDb((db) => request(db.transaction(STORE, "readonly").objectStore(STORE).get(key)));
      // Values were written by this app; callers validate shapes they care about.
      return value as T | undefined;
    },
    async set<T>(key: string, value: T): Promise<void> {
      await withDb((db) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(value, key);
        return done(tx);
      });
    },
    async remove(key: string): Promise<void> {
      await withDb((db) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(key);
        return done(tx);
      });
    },
  };
}
