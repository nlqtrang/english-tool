import { AUTH_WORKER_URL, SYNC_META_KEY, createAuthClient } from "@english-tool/core";
import { afterFirstPaint, completeSignInFromUrl } from "./auth/signin";
import type { App } from "./state/app";
import { createSyncRunner, setActiveSyncRunner } from "./sync/runner";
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
        // The account may differ from the last one: sync as a fresh device (union, remote settings win).
        await app.kv.remove(SYNC_META_KEY);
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
