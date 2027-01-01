import { z } from "zod";
import type { TokenResponse, WorkerError } from "@english-tool/core/auth/wire";
import { readTextCapped } from "./http";

// Calls Google's OAuth token endpoint. Nothing from the request or response body is ever logged or
// returned to the client: the log line carries only the route, the upstream status and Google's
// short error code.

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const UPSTREAM_TIMEOUT_MS = 10_000;
const MAX_UPSTREAM_BODY_BYTES = 64 * 1024;

export type Route = "/token" | "/refresh";

const GoogleTokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
  refresh_token: z.string().min(1).optional(),
});

// `error_description` is intentionally not read: it is free text and is never logged or returned.
const GoogleErrorSchema = z.object({
  // Google's codes are short snake_case identifiers (invalid_grant, invalid_client, ...). Anything else
  // is not logged verbatim.
  error: z.string().regex(/^[a-z_]{1,64}$/),
});

export type UpstreamResult =
  | { ok: true; token: TokenResponse }
  | { ok: false; status: number; error: WorkerError["error"] };

function log(route: Route, upstreamStatus: number | null, googleError: string | null, isError: boolean): void {
  const line = JSON.stringify({ route, upstreamStatus, googleError });
  if (isError) console.error(line);
  else console.log(line);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * POSTs the form to Google and maps the answer to the wire contract.
 * `invalid_grant` → 401 reauth; other 4xx → 400 bad-request; 3xx (never followed), 5xx, network, timeout or an
 * unreadable success body → 502 upstream.
 */
export async function requestGoogleToken(route: Route, form: URLSearchParams): Promise<UpstreamResult> {
  let response: Response;
  try {
    response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: form,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      // Never follow a redirect: the form (code, refresh token, client secret) goes only to Google.
      redirect: "manual",
    });
  } catch {
    // Timeout or network failure. The error object is not logged: it could echo the request.
    log(route, null, null, true);
    return { ok: false, status: 502, error: "upstream" };
  }

  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => undefined);
    log(route, response.status, null, true);
    return { ok: false, status: 502, error: "upstream" };
  }

  const text = await readTextCapped(response.body, MAX_UPSTREAM_BODY_BYTES);
  const json = text === null ? undefined : parseJson(text);

  if (response.ok) {
    const parsed = GoogleTokenSchema.safeParse(json);
    if (!parsed.success) {
      log(route, response.status, null, true);
      return { ok: false, status: 502, error: "upstream" };
    }
    log(route, response.status, null, false);
    const token: TokenResponse = { accessToken: parsed.data.access_token, expiresIn: parsed.data.expires_in };
    // /refresh never hands out a refresh token: the client keeps the one it already has.
    if (route === "/token" && parsed.data.refresh_token !== undefined) {
      token.refreshToken = parsed.data.refresh_token;
    }
    return { ok: true, token };
  }

  const googleError = GoogleErrorSchema.safeParse(json);
  const code = googleError.success ? googleError.data.error : null;
  log(route, response.status, code, true);

  if (code === "invalid_grant") return { ok: false, status: 401, error: "reauth" };
  if (response.status >= 400 && response.status < 500) return { ok: false, status: 400, error: "bad-request" };
  return { ok: false, status: 502, error: "upstream" };
}
