import { RefreshRequestSchema, TokenRequestSchema } from "@english-tool/core/auth/wire";
import { requestGoogleToken, type Route } from "./google";
import { errorResponse, jsonResponse, notFoundResponse, parseList, preflightResponse, readTextCapped } from "./http";

// Auth Worker: exchanges authorization codes (POST /token) and refreshes access tokens (POST /refresh)
// for the web app and the extension. It is the only holder of the Google client secret.
//
// Guard order: Origin allowlist → method/path → body size and schema → redirect URI allowlist.

const MAX_BODY_BYTES = 8 * 1024;

function toRoute(pathname: string): Route | null {
  return pathname === "/token" || pathname === "/refresh" ? pathname : null;
}

/** Reads and JSON-parses a body of at most MAX_BODY_BYTES; undefined when too large or not JSON. */
async function readJsonBody(request: Request): Promise<unknown> {
  const declared = request.headers.get("Content-Length");
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isSafeInteger(length) || length < 0 || length > MAX_BODY_BYTES) return undefined;
  }
  // The declared length is only a fast path: the cap is enforced on the bytes actually read.
  const text = await readTextCapped(request.body, MAX_BODY_BYTES);
  if (text === null) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function handleToken(request: Request, env: Env, origin: string): Promise<Response> {
  const parsed = TokenRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) return errorResponse(400, "bad-request", origin);
  const { code, codeVerifier, redirectUri } = parsed.data;
  // Exact match only: an unlisted redirect URI is never forwarded to Google.
  if (!parseList(env.ALLOWED_REDIRECT_URIS).includes(redirectUri)) {
    return errorResponse(400, "bad-request", origin);
  }
  const result = await requestGoogleToken(
    "/token",
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
    }),
  );
  return result.ok ? jsonResponse(200, result.token, origin) : errorResponse(result.status, result.error, origin);
}

async function handleRefresh(request: Request, env: Env, origin: string): Promise<Response> {
  const parsed = RefreshRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) return errorResponse(400, "bad-request", origin);
  const result = await requestGoogleToken(
    "/refresh",
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: parsed.data.refreshToken,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
    }),
  );
  return result.ok ? jsonResponse(200, result.token, origin) : errorResponse(result.status, result.error, origin);
}

export default {
  async fetch(request, env): Promise<Response> {
    const origin = request.headers.get("Origin");
    if (origin === null || !parseList(env.ALLOWED_ORIGINS).includes(origin)) {
      return errorResponse(403, "forbidden", null);
    }

    const route = toRoute(new URL(request.url).pathname);
    if (route === null) return notFoundResponse(origin);
    if (request.method === "OPTIONS") return preflightResponse(origin);
    if (request.method !== "POST") return notFoundResponse(origin);

    try {
      return route === "/token" ? await handleToken(request, env, origin) : await handleRefresh(request, env, origin);
    } catch {
      // Unexpected failure (e.g. the client aborted mid-body). The error itself is not logged: it could
      // carry request data.
      console.error(JSON.stringify({ route, upstreamStatus: null, googleError: null }));
      return errorResponse(502, "upstream", origin);
    }
  },
} satisfies ExportedHandler<Env>;
