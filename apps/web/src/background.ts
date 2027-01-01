import { AUTH_WORKER_URL, SYNC_META_KEY, createAuthClient, readSyncMeta } from "@english-tool/core";
import { afterFirstPaint, completeSignInFromUrl } from "./auth/signin";
import type { App } from "./state/app";
import { createSyncRunner, setActiveSyncRunner } from "./sync/runner";
import { SYNC_LOCK, withLock } from "./sync/tabs";
import { showToast } from "./ui/Toast";

/** Called once from main.tsx after the first render. */
export function startBackground(app: App): void {
  const auth = createAuthClient({
    fetchFn: fetch.bind(globalThis),
    workerUrl: AUTH_WORKER_URL,
    store: app.kv,
    now: app.now,
  });
  const runner = createSyncRunner(app, auth);
  setActiveSyncRunner(runner);

  void (async () => {
    try {
      const signIn = await completeSignInFromUrl(auth);
      if (signIn === "signed-in") {
        // A re-sign-in (e.g. after reauth) keeps the merge baseline, so local settings/key
        // changes still win. Only the cached file id is dropped in case the account changed.
        // An explicit sign-out already removed the whole meta (fresh device).
        // Under the sync lock so a sync running in another tab cannot write the old id back.
        await withLock(SYNC_LOCK, async () => {
          const meta = await readSyncMeta(app.kv);
          if (meta.fileId !== null) await app.kv.set(SYNC_META_KEY, { ...meta, fileId: null });
        });
      } else if (signIn === "error") {
        await afterFirstPaint(); // the toast host subscribes in an effect
        showToast("Đăng nhập không thành công");
      }
    } catch {
      // Storage failure; start() below still reports the real sign-in state.
    }
    await runner.start().catch(() => undefined);
  })();
}
