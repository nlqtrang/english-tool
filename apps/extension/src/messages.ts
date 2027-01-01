import { z } from "zod";
import {
  CaptureContextSchema,
  LookupResultSchema,
  type Card,
  type LookupErrorKind,
  type LookupResult,
  type Settings,
} from "@english-tool/core";

/** Last size the user resized the lookup popup to. Per device, so not part of synced Settings. */
export const PopupSizeSchema = z.object({
  width: z.number().int().min(280).max(1600),
  height: z.number().int().min(160).max(1600),
});
export type PopupSize = z.infer<typeof PopupSizeSchema>;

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
  z.object({ type: z.literal("find-card"), headword: z.string(), senseKey: z.string() }),
  z.object({ type: z.literal("open-options") }),
  z.object({ type: z.literal("get-popup-size") }),
  z.object({ type: z.literal("set-popup-size"), size: PopupSizeSchema }),
]);
export type Request = z.infer<typeof RequestSchema>;

interface ResponseMap {
  lookup: LookupResult;
  save: { card: Card; created: boolean };
  "set-productive": Card;
  "get-settings": Settings;
  "find-card": Card | null;
  "open-options": { ok: true };
  "get-popup-size": PopupSize | null;
  "set-popup-size": { ok: true };
}

export interface ErrorResponse {
  error: LookupErrorKind | "invalid-request" | "internal";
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
