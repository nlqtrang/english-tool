import {
  applyLookupLapse,
  isLookupError,
  lookup,
  saveCapture,
  setProductive,
  type CardRepository,
  type KeyValueStore,
  type LookupDeps,
} from "@english-tool/core";
import { RequestSchema, type ErrorResponse, type Request } from "../messages";
import { getPopupSize, setPopupSize } from "./ui-prefs";

export interface RouterDeps {
  repo: CardRepository;
  /** Device-local UI preferences (popup size). */
  kv: KeyValueStore;
  lookupDeps: LookupDeps;
  /** Called after a pending card is saved (kicks off background enrichment). */
  onPendingSaved: () => void;
}

async function handle(req: Request, deps: RouterDeps): Promise<unknown> {
  const now = Date.now();
  switch (req.type) {
    case "lookup": {
      const result = await lookup({ text: req.text, context: req.context }, deps.lookupDeps);
      await applyLookupLapse(deps.repo, result, now);
      return result;
    }
    case "save": {
      const out = await saveCapture(deps.repo, req.capture, req.result, now);
      if (out.card.status === "pending") deps.onPendingSaved();
      return out;
    }
    case "set-productive":
      return setProductive(deps.repo, req.cardId, req.on, now);
    case "get-settings":
      return deps.repo.getSettings();
    case "find-card":
      return (await deps.repo.findByKey(req.headword, req.senseKey)) ?? null;
    case "open-options":
      // Content scripts cannot call openOptionsPage themselves.
      await browser.runtime.openOptionsPage();
      return { ok: true };
    case "get-popup-size":
      return getPopupSize(deps.kv);
    case "set-popup-size":
      await setPopupSize(deps.kv, req.size);
      return { ok: true };
  }
}

export function registerRouter(deps: RouterDeps): void {
  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return false;
    const parsed = RequestSchema.safeParse(message);
    if (!parsed.success) {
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
