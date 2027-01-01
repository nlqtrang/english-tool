import { z } from "zod";
import {
  AUTH_WORKER_URL,
  GOOGLE_CLIENT_ID,
  buildAuthUrl,
  createAuthClient,
  createPkce,
  randomState,
  type AuthClient,
  type KeyValueStore,
} from "@english-tool/core";

/**
 * A fresh AuthClient over storage.local (tokens under TOKENS_STORAGE_KEY, readable only by
 * trusted contexts). Created per use: no module-level state survives a worker restart.
 */
export function authClient(kv: KeyValueStore): AuthClient {
  return createAuthClient({ fetchFn: fetch.bind(globalThis), workerUrl: AUTH_WORKER_URL, store: kv, now: Date.now });
}

/** The OAuth redirect back from Google (`https://<extension-id>.chromiumapp.org/?code=…&state=…`). */
const RedirectParamsSchema = z.object({ code: z.string().min(1), state: z.string().min(1) });

/** What the code exchange needs. Kept in memory only, for the moment between redirect and exchange. */
export interface Authorization {
  code: string;
  verifier: string;
  redirectUri: string;
}

/**
 * Google consent with PKCE + state in a browser-managed auth window. Returns null when the
 * user closed the window, Google returned an error, or the state did not match. Never logs
 * or surfaces the code, the state, or the redirect URL.
 */
export async function authorize(): Promise<Authorization | null> {
  const redirectUri = browser.identity.getRedirectURL();
  const { verifier, challenge } = await createPkce();
  const state = randomState();
  const url = buildAuthUrl({ clientId: GOOGLE_CLIENT_ID, redirectUri, state, codeChallenge: challenge });

  let responseUrl: string | undefined;
  try {
    responseUrl = await browser.identity.launchWebAuthFlow({ url, interactive: true });
  } catch {
    return null; // closed by the user, or the flow could not start
  }
  if (!responseUrl || !responseUrl.startsWith(redirectUri)) return null;

  let params: URLSearchParams;
  try {
    params = new URL(responseUrl).searchParams;
  } catch {
    return null;
  }
  if (params.has("error")) return null;
  const parsed = RedirectParamsSchema.safeParse({ code: params.get("code"), state: params.get("state") });
  if (!parsed.success || parsed.data.state !== state) return null;
  return { code: parsed.data.code, verifier, redirectUri };
}

/** Sign-in = consent + code exchange (tokens land in storage.local). False when not completed. */
export async function signIn(auth: AuthClient, beforeExchange: () => Promise<void>): Promise<boolean> {
  const grant = await authorize();
  if (!grant) return false;
  await beforeExchange();
  await auth.exchangeCode(grant.code, grant.verifier, grant.redirectUri);
  return true;
}
