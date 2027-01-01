import { useState } from "preact/hooks";
import { PRIVACY_URL, type SyncErrorKind } from "@english-tool/core";
import { IconAlert, IconCheck, IconSync, relativeTime, sharedStrings, useLang, useT } from "@english-tool/ui";
import { startSignIn, useSignInPhase } from "../../auth/signin";
import { getSyncRunner, useNow, useSyncStatus } from "../../sync/runner";
import { showToast } from "../../ui/Toast";
import { useShortcuts } from "../../ui/shortcuts";
import { KeyHint, SectionHead } from "./parts";
import { settingsStrings } from "./strings";

/**
 * Account shortcuts: `keys` are KeyboardEvent.key values (both cases where Shift must not
 * matter), `label` is what the kbd hints and the shortcut table show. `shift` requires the
 * Shift key itself, so Caps Lock + O does not count as Shift+O.
 */
export const ACCOUNT_KEYS = {
  signIn: { keys: ["g", "G"], label: "G", shift: false },
  syncNow: { keys: ["s", "S"], label: "S", shift: false },
  signOut: { keys: ["o", "O"], label: "Shift+O", shift: true },
} as const;

type SyncErrorKey = "sync.signedOut" | "sync.reauth" | "sync.offline" | "sync.driveError" | "sync.badFile" | "sync.tooNewWeb";
const ERROR_KEY: Record<SyncErrorKind, SyncErrorKey> = {
  "signed-out": "sync.signedOut",
  reauth: "sync.reauth",
  offline: "sync.offline",
  "drive-error": "sync.driveError",
  "bad-file": "sync.badFile",
  "too-new": "sync.tooNewWeb",
};

function Pending({ text }: { text: string }) {
  return (
    <p class="set-pending" role="status">
      <span class="set-spinner" aria-hidden="true" />
      {text}
    </p>
  );
}

/** Only the actions available right now get a key, so an unavailable one does not eat it. */
function shortcutMap(
  entries: [{ keys: readonly string[]; shift: boolean }, () => void, boolean][],
): Record<string, (e: KeyboardEvent) => void> {
  const map: Record<string, (e: KeyboardEvent) => void> = {};
  for (const [{ keys, shift }, fn, enabled] of entries) {
    if (!enabled) continue;
    for (const key of keys) {
      map[key] = (e) => {
        if (!shift || e.shiftKey) fn();
      };
    }
  }
  return map;
}

export function Account() {
  const t = useT(settingsStrings);
  const ts = useT(sharedStrings);
  const lang = useLang();
  const status = useSyncStatus();
  const phase = useSignInPhase();
  const now = useNow(30_000, Date.now);
  const [signingOut, setSigningOut] = useState(false);

  // While the status still holds its "signed-out" placeholder, the sign-in phase decides.
  const view =
    phase === "exchanging"
      ? "exchanging"
      : status.state === "signed-out" && phase === "starting"
        ? "checking"
        : status.state === "signed-out"
          ? "signed-out"
          : status.state === "error" && status.error === "reauth"
            ? "reauth"
            : "signed-in";
  const redirecting = phase === "redirecting";
  const canSignIn = (view === "signed-out" || view === "reauth") && !redirecting && !signingOut;
  const canSyncNow = view === "signed-in" && status.state !== "syncing" && !signingOut;
  const canSignOut = (view === "signed-in" || view === "reauth") && !redirecting && !signingOut;

  const signIn = async () => {
    try {
      await startSignIn();
    } catch {
      showToast(t("account.signInFailed"), "error");
    }
  };

  const syncNow = async () => {
    await getSyncRunner()?.syncNow();
  };

  const signOut = async () => {
    setSigningOut(true);
    try {
      await getSyncRunner()?.signOut();
      showToast(t("account.signedOut"), "ok");
    } catch {
      showToast(ts("error.generic"), "error");
    } finally {
      setSigningOut(false);
    }
  };

  useShortcuts(
    shortcutMap([
      [ACCOUNT_KEYS.signIn, () => void signIn(), canSignIn],
      [ACCOUNT_KEYS.syncNow, () => void syncNow(), canSyncNow],
      [ACCOUNT_KEYS.signOut, () => void signOut(), canSignOut],
    ]),
  );

  const signInButton = (label: string) => (
    <button type="button" class="btn-primary" disabled={!canSignIn} onClick={() => void signIn()}>
      {redirecting ? t("account.redirecting") : label}
      {redirecting ? null : <KeyHint label={ACCOUNT_KEYS.signIn.label} />}
    </button>
  );

  const signOutButton = (
    <button type="button" class="btn-ghost" disabled={!canSignOut} onClick={() => void signOut()}>
      {t("account.signOut")}
      <KeyHint label={ACCOUNT_KEYS.signOut.label} />
    </button>
  );

  let body;
  if (view === "exchanging") {
    body = <Pending text={t("account.exchanging")} />;
  } else if (view === "checking") {
    body = <Pending text={t("account.checking")} />;
  } else if (view === "signed-out") {
    body = (
      <>
        <p class="muted set-text">{t("account.signedOutNote")}</p>
        <div class="row">{signInButton(t("account.signIn"))}</div>
      </>
    );
  } else if (view === "reauth") {
    body = (
      <>
        <div class="notice notice-warn" role="status">
          <IconAlert />
          <p>{t("account.reauth")}</p>
        </div>
        <div class="row">
          {signInButton(t("account.signInAgain"))}
          {signOutButton}
        </div>
      </>
    );
  } else {
    const line =
      status.state === "syncing"
        ? ts("sync.syncing")
        : status.state === "ok"
          ? ts("sync.lastSynced", { time: relativeTime(status.at, now, lang) })
          : status.state === "error"
            ? ts(ERROR_KEY[status.error])
            : ts("sync.never");
    const tone = status.state === "error" ? "bad" : status.state === "syncing" ? "busy" : "ok";
    body = (
      <>
        <p class="muted set-text">{t("account.signedIn")}</p>
        <p class={`set-sync set-sync-${tone}`} role="status">
          {tone === "ok" ? <IconCheck size={18} /> : null}
          {tone === "busy" ? <IconSync size={18} class="spin" /> : null}
          {tone === "bad" ? <IconAlert size={18} /> : null}
          <span>{line}</span>
        </p>
        <div class="row">
          <button type="button" class="btn-primary" disabled={!canSyncNow} onClick={() => void syncNow()}>
            {t("account.syncNow")}
            <KeyHint label={ACCOUNT_KEYS.syncNow.label} />
          </button>
          {signOutButton}
        </div>
      </>
    );
  }

  return (
    <section class="surface set-section" aria-labelledby="set-account">
      <SectionHead id="set-account" Icon={IconSync} title={t("account.title")} intro={t("account.intro")} />
      <div class="stack">{body}</div>
      <a class="set-text" href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
        {ts("common.privacy")}
      </a>
    </section>
  );
}
