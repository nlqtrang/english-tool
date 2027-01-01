import type { KeyValueStore } from "@english-tool/core";

export const GEMINI_KEY_STORAGE_KEY = "secret:geminiKey";

/** browser.storage.local as a KeyValueStore. Background/extension pages only. */
export function extensionStore(): KeyValueStore {
  return {
    async get<T>(key: string) {
      const out = await browser.storage.local.get(key);
      return out[key] as T | undefined;
    },
    async set<T>(key: string, value: T) {
      await browser.storage.local.set({ [key]: value });
    },
    async remove(key: string) {
      await browser.storage.local.remove(key);
    },
  };
}

/** Content scripts must never read stored keys/tokens. */
export async function lockStorageToTrustedContexts(): Promise<void> {
  await browser.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
}

export async function getGeminiKey(): Promise<string | null> {
  const out = await browser.storage.local.get(GEMINI_KEY_STORAGE_KEY);
  const v = out[GEMINI_KEY_STORAGE_KEY];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Empty string removes the key. The key itself is never sent out of the background. */
export async function setGeminiKey(key: string): Promise<void> {
  const trimmed = key.trim();
  if (trimmed) await browser.storage.local.set({ [GEMINI_KEY_STORAGE_KEY]: trimmed });
  else await browser.storage.local.remove(GEMINI_KEY_STORAGE_KEY);
}
