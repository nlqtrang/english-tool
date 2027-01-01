import { isErrorResponse, send, type Request, type ResponseOf } from "../../messages";

/** Sends a request and throws on an error response, so callers get the success type. */
export async function call<R extends Request>(req: R): Promise<Exclude<ResponseOf<R>, { error: unknown }>> {
  const res = await send(req);
  if (isErrorResponse(res)) throw new Error(res.error);
  return res as Exclude<ResponseOf<R>, { error: unknown }>;
}
