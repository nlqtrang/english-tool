import { AUTH_WORKER_URL, DEFAULT_SETTINGS, SYNC_META_KEY, createAuthClient, readSyncMeta, type Lang } from "@english-tool/core";
import { translate } from "@english-tool/ui";
import { afterFirstPaint, completeSignInFromUrl } from "./auth/signin";
import type { App } from "./state/app";
import { createSyncRunner, setActiveSyncRunner } from "./sync/runner";
import { SYNC_LOCK, withLock } from "./sync/tabs";
import { shellStrings } from "./ui/strings";
import { showToast } from "./ui/Toast";

/** The UI language outside components: the stored setting, as the root renders it. */
async function currentLang(app: App): Promise<Lang> {
  try {
    return (await app.repo.getSettings()).language;
  } catch {
    return DEFAULT_SETTINGS.language;
  }
}

/** Called once from main.tsx after the first render. */
export function startBackground(app: App): void {
  const auth = createAuthClient({
    fetchFn: fetch.bind(globalThis),
    // Local dev talks to `wrangler dev`; production builds use the deployed Worker.
    workerUrl: import.meta.env.DEV ? "http://localhost:8787" : AUTH_WORKER_URL,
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
        const lang = await currentLang(app);
        await afterFirstPaint(); // the toast host subscribes in an effect
        // Shell catalog: the toast can show on whichever page the sign-in started from.
        showToast(translate(shellStrings, lang, "auth.signInFailed"), "error");
      }
    } catch {
      // Storage failure; start() below still reports the real sign-in state.
    }
    await runner.start().catch(() => undefined);
  })();
}
