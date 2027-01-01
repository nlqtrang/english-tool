import { createRepository, type LookupDeps } from "@english-tool/core";
import { ENRICH_ALARM, ENRICH_PERIOD_MINUTES, enrichAllPending } from "../background/enrich";
import { installPdfRedirect } from "../background/pdf";
import { registerRouter } from "../background/router";
import { extensionStore, getGeminiKey, lockStorageToTrustedContexts } from "../background/storage";
import type { CommandMessage } from "../messages";

export default defineBackground(() => {
  void lockStorageToTrustedContexts();
  // Dynamic rules persist, but refreshing on every start keeps the viewer URL current.
  installPdfRedirect().catch(() => console.error("[english-tool] PDF redirect rule failed"));

  const kv = extensionStore();
  const repo = createRepository(kv);
  const lookupDeps: LookupDeps = {
    // Bound: calling an unbound `fetch` as a method throws "Illegal invocation".
    fetchFn: fetch.bind(globalThis),
    getApiKey: getGeminiKey,
    cache: kv,
  };
  const enrich = () => void enrichAllPending(repo, lookupDeps, Date.now());

  registerRouter({ repo, kv, lookupDeps, onPendingSaved: enrich });

  // Pending cards: retry on startup and every 15 minutes.
  void browser.alarms.create(ENRICH_ALARM, { periodInMinutes: ENRICH_PERIOD_MINUTES });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ENRICH_ALARM) enrich();
  });
  browser.runtime.onStartup.addListener(enrich);
  browser.runtime.onInstalled.addListener(enrich);

  // Keyboard commands are forwarded to the active tab's content script.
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
