import type { ComponentChildren } from "preact";
import {
  IconAdd,
  IconAlert,
  IconCards,
  IconCheck,
  IconReview,
  IconSets,
  IconSettings,
  IconSync,
  relativeTime,
  sharedStrings,
  useLang,
  useT,
  type IconComponent,
} from "@english-tool/ui";
import { useSignInPhase } from "../auth/signin";
import { href, type Route } from "../router";
import { useNow, useSyncStatus, type SyncStatus as SyncStatusValue } from "../sync/runner";
import { shellStrings, type ShellKey } from "./strings";
import { ToastHost } from "./Toast";

const NAV: { key: ShellKey; Icon: IconComponent; route: Route; pages: Route["page"][] }[] = [
  { key: "nav.review", Icon: IconReview, route: { page: "review", filter: { kind: "all" } }, pages: ["review"] },
  { key: "nav.cards", Icon: IconCards, route: { page: "cards" }, pages: ["cards", "card"] },
  { key: "nav.add", Icon: IconAdd, route: { page: "add" }, pages: ["add"] },
  { key: "nav.sets", Icon: IconSets, route: { page: "sets" }, pages: ["sets"] },
  { key: "nav.settings", Icon: IconSettings, route: { page: "settings" }, pages: ["settings"] },
];

type Tone = "ok" | "busy" | "bad" | "off";

function toneOf(s: SyncStatusValue): Tone {
  switch (s.state) {
    case "signed-out":
      return "off";
    case "syncing":
      return "busy";
    case "ok":
      return "ok";
    case "error":
      return "bad";
  }
}

/**
 * Sync status pill; links to the account section in Settings. While the runner status still
 * holds its "signed-out" placeholder, the sign-in phase decides (same rule as Account), so a
 * code exchange or a signed-in start-up never reads as "signed out".
 */
function SyncStatus() {
  const t = useT(sharedStrings);
  const ts = useT(shellStrings);
  const lang = useLang();
  const status = useSyncStatus();
  const phase = useSignInPhase();
  const now = useNow(30_000, Date.now);
  const pending = phase === "exchanging" ? "auth.signingIn" : status.state === "signed-out" && phase === "starting" ? "auth.checking" : null;
  const label = pending
    ? ts(pending)
    : status.state === "signed-out"
      ? t("sync.signedOut")
      : status.state === "syncing"
        ? t("sync.syncing")
        : status.state === "ok"
          ? t("sync.ok", { time: relativeTime(status.at, now, lang) })
          : status.error === "reauth"
            ? t("sync.reauth")
            : t("sync.error");
  const tone: Tone = pending ? "busy" : toneOf(status);
  return (
    <a class={`sync-status sync-${tone}`} href={href({ page: "settings" })}>
      {tone === "ok" ? <IconCheck size={16} /> : null}
      {tone === "busy" ? <IconSync size={16} class="spin" /> : null}
      {tone === "bad" ? <IconAlert size={16} /> : null}
      {tone === "off" ? <span class="sync-dot" aria-hidden="true" /> : null}
      <span class="sync-text">{label}</span>
    </a>
  );
}

function Brand() {
  const t = useT(shellStrings);
  return (
    <span class="brand">
      <span class="brand-mark" aria-hidden="true">
        En
      </span>
      <span>{t("brand")}</span>
    </span>
  );
}

/**
 * App shell: top bar (brand + sync status); navigation as a bottom tab bar on phones and a
 * side rail from 768 px.
 */
export function Layout({ route, children }: { route: Route; children: ComponentChildren }) {
  const t = useT(shellStrings);
  return (
    <div class="shell">
      {/* A button, not href="#main": the hash is the router's. */}
      <button type="button" class="skip-link" onClick={() => document.getElementById("main")?.focus()}>
        {t("skipToContent")}
      </button>
      <header class="topbar">
        <Brand />
        <SyncStatus />
      </header>
      <nav class="nav" aria-label={t("nav.label")}>
        {NAV.map(({ key, Icon, route: target, pages }) => (
          <a
            key={key}
            href={href(target)}
            class="nav-link"
            aria-current={pages.includes(route.page) ? "page" : undefined}
          >
            <span class="nav-icon">
              <Icon size={22} />
            </span>
            <span class="nav-label">{t(key)}</span>
          </a>
        ))}
      </nav>
      <main id="main" class="content" tabIndex={-1}>
        <div class="content-inner">{children}</div>
      </main>
      <ToastHost />
    </div>
  );
}
