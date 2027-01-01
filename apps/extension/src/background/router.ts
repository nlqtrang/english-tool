import {
  BackupTooNewError,
  applyLookupLapse,
  createSet,
  deleteSet,
  exportBackup,
  geminiLookup,
  importBackup,
  isLookupError,
  lookup,
  renameSet,
  saveCapture,
  setProductive,
  type Card,
  type CardRepository,
  type KeyValueStore,
  type LookupDeps,
} from "@english-tool/core";
import {
  PRIVILEGED_TYPES,
  RequestSchema,
  isErrorResponse,
  type CardSummary,
  type ErrorResponse,
  type GeminiStatus,
  type Request,
} from "../messages";
import type { Lock } from "./lock";
import { allowOriginalPdf } from "./pdf";
import { getGeminiKey, setGeminiKey } from "./storage";
import type { SyncService } from "./sync";
import { getUpdateStatus } from "./update";
import { getPopupSize, setPopupSize } from "./ui-prefs";

export interface RouterDeps {
  repo: CardRepository;
  /** Device-local UI preferences (popup size). */
  kv: KeyValueStore;
  /** Serializes multi-step card writes with each other and with enrichment. */
  lock: Lock;
  lookupDeps: LookupDeps;
  /** Called after a pending card is saved or a key is added (kicks off background enrichment). */
  onPendingSaved: () => void;
  /** Google sign-in and Drive sync; `scheduleSync()` runs after every request that changes synced data. */
  sync: SyncService;
}

interface Sender {
  url?: string;
  tab?: { id?: number };
}

const summary = (card: Card): CardSummary => ({ id: card.id, productive: card.productive, status: card.status });

/** Checks the stored key with a tiny real lookup (bypassing cache and fallback). */
async function testGemini(deps: RouterDeps): Promise<GeminiStatus> {
  const key = await getGeminiKey();
  if (!key) return "no-key";
  try {
    await geminiLookup({ text: "hello", context: "" }, key, deps.lookupDeps.fetchFn);
    return "ok";
  } catch (e) {
    return isLookupError(e) ? e.kind : "bad-response";
  }
}

function backupFileName(now: number): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `english-tool-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

/** Requests whose success changes cards, sets, settings or the Gemini key (all synced). */
const SYNCED_CHANGES: ReadonlySet<Request["type"]> = new Set([
  "save",
  "set-productive",
  "save-settings",
  "set-gemini-key",
  "create-set",
  "rename-set",
  "delete-set",
  "import",
]);

function scheduleSync(deps: RouterDeps): void {
  deps.sync.scheduleSync().catch(() => console.error("[english-tool] sync schedule failed"));
}

async function handle(req: Request, sender: Sender, deps: RouterDeps): Promise<unknown> {
  const now = Date.now();
  const { repo, lock } = deps;
  switch (req.type) {
    case "lookup": {
      // Network first (no lock held), then the short card write under the lock.
      const result = await lookup({ text: req.text, context: req.context }, deps.lookupDeps);
      const lapsed = await lock(() => applyLookupLapse(repo, result, Date.now()));
      if (lapsed) scheduleSync(deps); // a re-lookup lapsed a reviewed card's schedule
      return result;
    }
    case "save": {
      const out = await lock(() => saveCapture(repo, req.capture, req.result, now));
      if (out.card.status === "pending") deps.onPendingSaved();
      return { card: summary(out.card), created: out.created };
    }
    case "set-productive":
      return summary(await lock(() => setProductive(repo, req.cardId, req.on, now)));
    case "get-settings":
      return repo.getSettings();
    case "find-card": {
      const card = await repo.findByKey(req.headword, req.senseKey);
      return card ? { ...summary(card), hasSentence: card.contexts.some((c) => c.sentence === req.sentence) } : null;
    }
    case "open-options":
      // Content scripts cannot call openOptionsPage themselves.
      await browser.runtime.openOptionsPage();
      return { ok: true };
    case "get-popup-size":
      return getPopupSize(deps.kv);
    case "set-popup-size":
      await setPopupSize(deps.kv, req.size);
      return { ok: true };

    case "save-settings":
      return lock(async () => {
        const sets = await repo.allSets();
        const active = req.settings.activeSetId;
        // Never point at a set that doesn't exist (or was deleted).
        const valid = active === null || sets.some((s) => s.id === active && s.deletedAt === null);
        const settings = { ...req.settings, activeSetId: valid ? active : null };
        await repo.putSettings(settings);
        return settings;
      });
    case "set-gemini-key": {
      // Under the lock like the other synced writes, so it never lands inside a sync's apply.
      await lock(() => setGeminiKey(req.key));
      const status = await testGemini(deps);
      if (status === "ok") deps.onPendingSaved(); // fill cards saved while there was no key
      return { status };
    }
    case "get-gemini-status":
      return { hasKey: (await getGeminiKey()) !== null };
    case "test-gemini":
      return { status: await testGemini(deps) };
    case "list-sets":
      return (await repo.allSets()).filter((s) => s.deletedAt === null).sort((a, b) => a.createdAt - b.createdAt);
    case "create-set":
      return lock(() => createSet(repo, req.name, now));
    case "rename-set":
      return lock(() => renameSet(repo, req.id, req.name, now));
    case "delete-set":
      await lock(() => deleteSet(repo, req.id, now));
      return { ok: true };
    case "export":
      return { json: await exportBackup(repo, now), fileName: backupFileName(now) };
    case "import":
      try {
        return await lock(() => importBackup(repo, req.json, now));
      } catch (e) {
        if (e instanceof BackupTooNewError) return { error: "file-too-new" } satisfies ErrorResponse;
        return { error: "invalid-file" } satisfies ErrorResponse;
      }
    case "stats": {
      const live = (await repo.all()).filter((c) => c.deletedAt === null);
      return {
        total: live.length,
        pending: live.filter((c) => c.status === "pending").length,
        hasKey: (await getGeminiKey()) !== null,
      };
    }
    case "open-original-pdf": {
      const tabId = sender.tab?.id;
      const pdf = tabId === undefined || !sender.url ? null : await allowOriginalPdf(tabId, sender.url);
      return pdf ? { url: pdf.href } : ({ error: "invalid-request" } satisfies ErrorResponse);
    }
    case "auth-status":
      return deps.sync.status();
    case "sign-in":
      return deps.sync.signIn();
    case "sign-out":
      return deps.sync.signOut();
    case "sync-now":
      return deps.sync.syncNow();
    case "update-status":
      return getUpdateStatus();
  }
}

/** True when the message comes from one of our own extension pages (not a content script). */
function fromExtensionPage(sender: Sender): boolean {
  return sender.url?.startsWith(browser.runtime.getURL("/")) ?? false;
}

export function registerRouter(deps: RouterDeps): void {
  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return false;
    const parsed = RequestSchema.safeParse(message);
    if (!parsed.success || (PRIVILEGED_TYPES.has(parsed.data.type) && !fromExtensionPage(sender))) {
      sendResponse({ error: "invalid-request" } satisfies ErrorResponse);
      return false;
    }
    handle(parsed.data, sender, deps)
      .then((res: unknown) => {
        if (SYNCED_CHANGES.has(parsed.data.type) && !isErrorResponse(res)) {
          scheduleSync(deps);
        }
        sendResponse(res);
      })
      .catch((e: unknown) => {
        const error: ErrorResponse["error"] = isLookupError(e) ? e.kind : "internal";
        console.error(`[english-tool] ${parsed.data.type} failed: ${error}`);
        sendResponse({ error } satisfies ErrorResponse);
      });
    return true; // async response
  });
}
