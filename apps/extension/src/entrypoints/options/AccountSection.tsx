import { useEffect, useState } from "preact/hooks";
import { RELEASES_PAGE_URL, type SyncErrorKind } from "@english-tool/core";
import { relativeTime, sharedStrings, useLang, useT, type SharedKey } from "@english-tool/ui";
import type { AuthStatus } from "../../messages";
import { call } from "./call";
import { optionsStrings } from "./strings";

const SYNC_ERROR_KEY: Record<SyncErrorKind, SharedKey> = {
  "signed-out": "sync.signedOut",
  reauth: "sync.reauth",
  offline: "sync.offline",
  "drive-error": "sync.driveError",
  "bad-file": "sync.badFile",
  "too-new": "sync.tooNewExtension",
};

/** How often the open options page re-reads the sync status (background syncs run on alarms). */
const STATUS_POLL_MS = 15_000;

type AccountBusy = "sign-in" | "sign-out" | "sync" | null;

export function AccountSection() {
  const t = useT(optionsStrings);
  const ts = useT(sharedStrings);
  const lang = useLang();
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [busy, setBusy] = useState<AccountBusy>(null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "danger" } | null>(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const refresh = () => {
      setNow(Date.now());
      void call({ type: "auth-status" })
        .then(setStatus)
        .catch(() => undefined);
    };
    refresh();
    const id = setInterval(refresh, STATUS_POLL_MS);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const act = async (kind: Exclude<AccountBusy, null>) => {
    setBusy(kind);
    setMessage(null);
    try {
      const next = await call({ type: kind === "sync" ? "sync-now" : kind });
      setStatus(next);
      if (kind === "sign-in" && !next.signedIn) setMessage({ text: t("account.signInFailed"), tone: "danger" });
      if (kind === "sign-out") setMessage({ text: t("account.signedOutNote"), tone: "ok" });
    } catch {
      setMessage({ text: ts("error.generic"), tone: "danger" });
    } finally {
      setNow(Date.now());
      setBusy(null);
    }
  };

  const signInButton = (label: string) => (
    <button type="button" class="btn btn-primary" disabled={busy !== null} onClick={() => void act("sign-in")}>
      {busy === "sign-in" ? t("account.signingIn") : label}
    </button>
  );
  const signOutButton = (
    <button type="button" class="btn" disabled={busy !== null} onClick={() => void act("sign-out")}>
      {t("account.signOut")}
    </button>
  );

  let body;
  if (!status) {
    body = <p class="muted">{ts("state.loading")}</p>;
  } else if (status.lastError === "reauth") {
    body = (
      <>
        <p class="danger" role="status">
          <b>{t("account.reauthBold")}</b>
          {t("account.reauthRest")}
        </p>
        <div class="row">
          {signInButton(t("account.signInAgain"))}
          {status.signedIn ? signOutButton : null}
        </div>
      </>
    );
  } else if (!status.signedIn) {
    body = (
      <>
        <p class="muted">{t("account.intro")}</p>
        <div class="row">{signInButton(t("account.signIn"))}</div>
      </>
    );
  } else {
    let line: string;
    let tone: "muted" | "danger" = "muted";
    if (busy === "sync") line = ts("sync.syncing");
    else if (status.lastError) {
      line = ts(SYNC_ERROR_KEY[status.lastError]);
      tone = "danger";
    } else if (status.lastSyncAt !== null) line = ts("sync.lastSynced", { time: relativeTime(status.lastSyncAt, now, lang) });
    else line = ts("sync.never");
    body = (
      <>
        <p>{t("account.signedIn")}</p>
        <p class={`small ${tone}`} role="status" aria-live="polite">
          {line}
          {status.lastError === "too-new" ? (
            <>
              {" "}
              <a href={RELEASES_PAGE_URL} target="_blank" rel="noreferrer noopener">
                {ts("common.download")}
              </a>
            </>
          ) : null}
          {status.lastError && status.lastSyncAt !== null ? (
            <span class="muted">{t("account.lastSuccess", { time: relativeTime(status.lastSyncAt, now, lang) })}</span>
          ) : null}
        </p>
        <div class="row">
          <button type="button" class="btn btn-primary" disabled={busy !== null} onClick={() => void act("sync")}>
            {t("account.syncNow")}
          </button>
          {signOutButton}
        </div>
      </>
    );
  }

  return (
    <section class="card stack" aria-labelledby="sec-account">
      <h2 id="sec-account">{t("account.title")}</h2>
      {body}
      {message ? (
        <p class={`small ${message.tone}`} role="status">
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
