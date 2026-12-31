import { createRepository, type LookupDeps } from "@english-tool/core";
import { registerRouter } from "../background/router";
import { extensionStore, getGeminiKey, lockStorageToTrustedContexts } from "../background/storage";

export default defineBackground(() => {
  void lockStorageToTrustedContexts();

  const kv = extensionStore();
  const repo = createRepository(kv);
  const lookupDeps: LookupDeps = {
    // Bound: calling an unbound `fetch` as a method throws "Illegal invocation".
    fetchFn: fetch.bind(globalThis),
    getApiKey: getGeminiKey,
    cache: kv,
  };

  registerRouter({ repo, lookupDeps, onPendingSaved: () => {} });
});
