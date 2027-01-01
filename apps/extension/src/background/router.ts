import {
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
  type CardRepository,
  type KeyValueStore,
  type LookupDeps,
} from "@english-tool/core";
import { PRIVILEGED_TYPES, RequestSchema, type ErrorResponse, type GeminiStatus, type Request } from "../messages";
import { getGeminiKey, setGeminiKey } from "./storage";
import { getPopupSize, setPopupSize } from "./ui-prefs";

export interface RouterDeps {
  repo: CardRepository;
  /** Device-local UI preferences (popup size). */
  kv: KeyValueStore;
  lookupDeps: LookupDeps;
  /** Called after a pending card is saved or a key is added (kicks off background enrichment). */
  onPendingSaved: () => void;
}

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

async function handle(req: Request, deps: RouterDeps): Promise<unknown> {
  const now = Date.now();
  const { repo } = deps;
  switch (req.type) {
    case "lookup": {
      const result = await lookup({ text: req.text, context: req.context }, deps.lookupDeps);
      await applyLookupLapse(repo, result, now);
      return result;
    }
    case "save": {
      const out = await saveCapture(repo, req.capture, req.result, now);
      if (out.card.status === "pending") deps.onPendingSaved();
      return out;
    }
    case "set-productive":
      return setProductive(repo, req.cardId, req.on, now);
    case "get-settings":
      return repo.getSettings();
    case "find-card":
      return (await repo.findByKey(req.headword, req.senseKey)) ?? null;
    case "open-options":
      // Content scripts cannot call openOptionsPage themselves.
      await browser.runtime.openOptionsPage();
      return { ok: true };
    case "get-popup-size":
      return getPopupSize(deps.kv);
    case "set-popup-size":
      await setPopupSize(deps.kv, req.size);
      return { ok: true };

    case "save-settings": {
      const sets = await repo.allSets();
      const active = req.settings.activeSetId;
      // Never point at a set that doesn't exist (or was deleted).
      const valid = active === null || sets.some((s) => s.id === active && s.deletedAt === null);
      const settings = { ...req.settings, activeSetId: valid ? active : null };
      await repo.putSettings(settings);
      return settings;
    }
    case "set-gemini-key": {
      await setGeminiKey(req.key);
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
      return createSet(repo, req.name, now);
    case "rename-set":
      return renameSet(repo, req.id, req.name, now);
    case "delete-set":
      await deleteSet(repo, req.id, now);
      return { ok: true };
    case "export":
      return { json: await exportBackup(repo, now), fileName: backupFileName(now) };
    case "import":
      try {
        return await importBackup(repo, req.json, now);
      } catch {
        return { error: "invalid-file" } satisfies ErrorResponse;
      }
    case "stats": {
      const live = (await repo.all()).filter((c) => c.deletedAt === null);
      return { total: live.length, pending: live.filter((c) => c.status === "pending").length };
    }
  }
}

/** True when the message comes from one of our own extension pages (not a content script). */
function fromExtensionPage(sender: { url?: string }): boolean {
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
    handle(parsed.data, deps)
      .then(sendResponse)
      .catch((e: unknown) => {
        const error: ErrorResponse["error"] = isLookupError(e) ? e.kind : "internal";
        console.error(`[english-tool] ${parsed.data.type} failed: ${error}`);
        sendResponse({ error } satisfies ErrorResponse);
      });
    return true; // async response
  });
}
