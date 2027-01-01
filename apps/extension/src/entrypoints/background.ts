import { createRepository, type LookupDeps } from "@english-tool/core";
import { ENRICH_ALARM, ENRICH_PERIOD_MINUTES, enrichAllPending } from "../background/enrich";
import { createLock } from "../background/lock";
import { forgetOriginalPdfAllow, installPdfRedirect } from "../background/pdf";
import { registerRouter } from "../background/router";
import { extensionStore, getGeminiKey, lockStorageToTrustedContexts } from "../background/storage";
import type { CommandMessage } from "../messages";

export default defineBackground(() => {
  void lockStorageToTrustedContexts();
  // Dynamic rules persist, but refreshing on every start keeps the viewer URL current.
  installPdfRedirect().catch(() => console.error("[english-tool] PDF redirect rule failed"));

  const kv = extensionStore();
  const repo = createRepository(kv);
  const lock = createLock();
  // Bound: calling an unbound `fetch` as a method throws "Illegal invocation".
  const fetchFn = fetch.bind(globalThis);
  const lookupDeps: LookupDeps = { fetchFn, getApiKey: getGeminiKey, cache: kv };
  const enrich = () => void enrichAllPending(repo, { fetchFn, getApiKey: getGeminiKey, lock });

  registerRouter({ repo, kv, lock, lookupDeps, onPendingSaved: enrich });

  // Pending cards: retry on every service-worker wake and every 15 minutes. The alarm is only
  // created when missing — re-creating it on each wake would restart its countdown forever.
  enrich();
  void browser.alarms.get(ENRICH_ALARM).then((existing) => {
    if (!existing) void browser.alarms.create(ENRICH_ALARM, { periodInMinutes: ENRICH_PERIOD_MINUTES });
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ENRICH_ALARM) enrich();
  });

  browser.tabs.onRemoved.addListener((tabId) => void forgetOriginalPdfAllow(tabId));

  // Keyboard commands are forwarded to the active tab (content script or our PDF viewer page).
  browser.commands.onCommand.addListener((name, tab) => {
    if (name !== "save-selection" && name !== "lookup-selection") return;
    const tabId = tab?.id;
    if (tabId === undefined) return;
    const msg: CommandMessage = { type: "command", name };
    browser.tabs.sendMessage(tabId, msg).catch(() => {
      /* no content script on this page (e.g. chrome:// pages) */
    });
  });
});
