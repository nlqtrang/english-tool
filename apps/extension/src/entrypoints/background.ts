import "../zod-config";
import { createRepository, type LookupDeps } from "@english-tool/core";
import { ENRICH_ALARM, ENRICH_PERIOD_MINUTES, enrichAndBackfill } from "../background/enrich";
import { createLock } from "../background/lock";
import { forgetOriginalPdfAllow, installPdfRedirect } from "../background/pdf";
import { registerRouter } from "../background/router";
import { extensionStore, getGeminiKey, lockStorageToTrustedContexts } from "../background/storage";
import { SYNC_PULL_ALARM, SYNC_PUSH_ALARM, createSyncService } from "../background/sync";
import { UPDATE_ALARM, UPDATE_PERIOD_MINUTES, checkForUpdate, refreshAndMaybeCheck } from "../background/update";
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
  // Enrichment and sync trigger each other: enriched (and backfilled) cards are pushed,
  // pending cards that arrive through a sync (or a key that does) are enriched. Old cards
  // without extras are backfilled right after the pending ones, on the same triggers.
  const enrich = () =>
    void enrichAndBackfill(repo, { fetchFn, getApiKey: getGeminiKey, lock })
      .then((done) => (done > 0 ? sync.scheduleSync() : undefined))
      .catch(() => console.error("[english-tool] sync schedule failed"));
  const sync = createSyncService({ repo, kv, lock, onSynced: enrich });

  registerRouter({ repo, kv, lock, lookupDeps, onPendingSaved: enrich, sync });

  // Pending cards: retry on every service-worker wake and every 15 minutes. The alarm is only
  // created when missing — re-creating it on each wake would restart its countdown forever.
  enrich();
  void browser.alarms.get(ENRICH_ALARM).then((existing) => {
    if (!existing) void browser.alarms.create(ENRICH_ALARM, { periodInMinutes: ENRICH_PERIOD_MINUTES });
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ENRICH_ALARM) enrich();
    if (alarm.name === UPDATE_ALARM) void checkForUpdate().catch(() => undefined);
    // Skipped inside while signed out or waiting for re-sign-in.
    if (alarm.name === SYNC_PUSH_ALARM || alarm.name === SYNC_PULL_ALARM) void sync.syncAuto();
  });

  // Drive sync: pull on browser start and every 15 minutes; pushes are debounced through the
  // sync-push alarm (see router). Like the enrich alarm, the pull alarm is only created when missing.
  void sync.ensurePullAlarm().catch(() => console.error("[english-tool] sync alarm failed"));
  browser.runtime.onStartup.addListener(() => void sync.syncAuto());

  // Update notice: a daily GitHub check (alarm created only when missing). The badge is refreshed
  // on startup/install so it clears right after the user updates, without waiting a day.
  void browser.alarms.get(UPDATE_ALARM).then((existing) => {
    if (!existing) void browser.alarms.create(UPDATE_ALARM, { periodInMinutes: UPDATE_PERIOD_MINUTES });
  });
  const updateOnStart = () => void refreshAndMaybeCheck().catch(() => undefined);
  browser.runtime.onStartup.addListener(updateOnStart);
  browser.runtime.onInstalled.addListener(updateOnStart);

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
