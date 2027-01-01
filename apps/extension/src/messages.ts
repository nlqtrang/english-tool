import { z } from "zod";
import {
  CaptureContextSchema,
  LookupResultSchema,
  SettingsSchema,
  type Card,
  type CardSet,
  type LookupErrorKind,
  type LookupResult,
  type Settings,
  type SyncErrorKind,
} from "@english-tool/core";

/** Last size the user resized the lookup popup to. Per device, so not part of synced Settings. */
export const PopupSizeSchema = z.object({
  width: z.number().int().min(280).max(1600),
  height: z.number().int().min(160).max(1600),
});
export type PopupSize = z.infer<typeof PopupSizeSchema>;

/** Backup files larger than this are rejected before parsing. */
export const MAX_IMPORT_CHARS = 20_000_000;

/** Result of checking the stored Gemini key with a tiny test lookup. */
export type GeminiStatus = "ok" | LookupErrorKind;

/**
 * Google account / Drive sync state for extension pages. Only these fields ever leave the
 * background: the sync meta also holds the Gemini key, and tokens never leave it.
 */
export interface AuthStatus {
  signedIn: boolean;
  lastSyncAt: number | null;
  lastError: SyncErrorKind | null;
}

/** Messages from content scripts / extension pages to the background. Validated in the router. */
export const RequestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("lookup"), text: z.string().min(1).max(500), context: z.string().max(1000) }),
  z.object({
    type: z.literal("save"),
    capture: z.object({ text: z.string().min(1).max(500), context: CaptureContextSchema }),
    result: LookupResultSchema.nullable(),
  }),
  z.object({ type: z.literal("set-productive"), cardId: z.string().min(1), on: z.boolean() }),
  z.object({ type: z.literal("get-settings") }),
  z.object({ type: z.literal("find-card"), headword: z.string(), senseKey: z.string(), sentence: z.string().max(1000) }),
  z.object({ type: z.literal("open-options") }),
  z.object({ type: z.literal("get-popup-size") }),
  z.object({ type: z.literal("set-popup-size"), size: PopupSizeSchema }),
  // Extension pages only (options / toolbar popup) — see PRIVILEGED_TYPES.
  z.object({ type: z.literal("save-settings"), settings: SettingsSchema }),
  z.object({ type: z.literal("set-gemini-key"), key: z.string().max(200) }),
  z.object({ type: z.literal("get-gemini-status") }),
  z.object({ type: z.literal("test-gemini") }),
  z.object({ type: z.literal("list-sets") }),
  z.object({ type: z.literal("create-set"), name: z.string().trim().min(1).max(60) }),
  z.object({ type: z.literal("rename-set"), id: z.string().min(1), name: z.string().trim().min(1).max(60) }),
  z.object({ type: z.literal("delete-set"), id: z.string().min(1) }),
  z.object({ type: z.literal("export") }),
  z.object({ type: z.literal("import"), json: z.string().max(MAX_IMPORT_CHARS) }),
  z.object({ type: z.literal("stats") }),
  z.object({ type: z.literal("open-original-pdf") }),
  z.object({ type: z.literal("auth-status") }),
  z.object({ type: z.literal("sign-in") }),
  z.object({ type: z.literal("sign-out") }),
  z.object({ type: z.literal("sync-now") }),
  z.object({ type: z.literal("update-status") }),
]);

/** Requests that change settings, secrets or the whole collection: never accepted from a content script. */
export const PRIVILEGED_TYPES: ReadonlySet<Request["type"]> = new Set([
  "save-settings",
  "set-gemini-key",
  "get-gemini-status",
  "test-gemini",
  "list-sets",
  "create-set",
  "rename-set",
  "delete-set",
  "export",
  "import",
  "stats",
  "open-original-pdf",
  "auth-status",
  "sign-in",
  "sign-out",
  "sync-now",
  "update-status",
]);

/**
 * What a content script may learn about a card. Content scripts run next to hostile pages,
 * so they never receive full cards (other source URLs, all contexts).
 */
export interface CardSummary {
  id: string;
  productive: boolean;
  status: Card["status"];
}
export type Request = z.infer<typeof RequestSchema>;

interface ResponseMap {
  lookup: LookupResult;
  save: { card: CardSummary; created: boolean };
  "set-productive": CardSummary;
  "get-settings": Settings;
  /** `hasSentence`: this exact context sentence is already stored on the card. */
  "find-card": (CardSummary & { hasSentence: boolean }) | null;
  "open-options": { ok: true };
  "get-popup-size": PopupSize | null;
  "set-popup-size": { ok: true };
  "save-settings": Settings;
  "set-gemini-key": { status: GeminiStatus };
  "get-gemini-status": { hasKey: boolean };
  "test-gemini": { status: GeminiStatus };
  "list-sets": CardSet[];
  "create-set": CardSet;
  "rename-set": CardSet;
  "delete-set": { ok: true };
  export: { json: string; fileName: string };
  import: { cards: number; sets: number };
  stats: { total: number; pending: number; hasKey: boolean };
  "open-original-pdf": { url: string };
  "auth-status": AuthStatus;
  "sign-in": AuthStatus;
  "sign-out": AuthStatus;
  "sync-now": AuthStatus;
  "update-status": { latestVersion: string | null; available: boolean };
}

export interface ErrorResponse {
  error: LookupErrorKind | "invalid-request" | "invalid-file" | "file-too-new" | "internal";
}

export type ResponseOf<R extends Request> = ResponseMap[R["type"]] | ErrorResponse;

export function isErrorResponse(x: unknown): x is ErrorResponse {
  return typeof x === "object" && x !== null && "error" in x;
}

export async function send<R extends Request>(req: R): Promise<ResponseOf<R>> {
  return (await browser.runtime.sendMessage(req)) as ResponseOf<R>;
}

/** Messages from the background to a tab (keyboard commands). */
export interface CommandMessage {
  type: "command";
  name: "save-selection" | "lookup-selection";
}
