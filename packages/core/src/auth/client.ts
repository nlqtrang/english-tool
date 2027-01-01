import { z } from "zod";
import type { KeyValueStore } from "../kv";
import { NETWORK_TIMEOUT_MS, isAbortError } from "../net";
import { AuthError } from "./errors";
import { TokenResponseSchema, WorkerErrorSchema, type RefreshRequest, type TokenRequest } from "./wire";

export interface StoredTokens {
  accessToken: string;
  expiresAt: number;
  refreshToken: string;
}

export const TOKENS_STORAGE_KEY = "secret:oauth";

export interface AuthClientDeps {
  fetchFn: typeof fetch;
  workerUrl: string;
  store: KeyValueStore;
  now: () => number;
}

export interface AuthClient {
  exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<void>;
  getAccessToken(forceRefresh?: boolean): Promise<string>; // throws AuthError
  isSignedIn(): Promise<boolean>;
  signOut(): Promise<void>;
}

const StoredTokensSchema = z.object({
  accessToken: z.string(),
  expiresAt: z.number(),
  refreshToken: z.string().min(1),
});

const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const EXPIRY_MARGIN_MS = 60_000;

export function createAuthClient(deps: AuthClientDeps): AuthClient {
  const { fetchFn, workerUrl, store, now } = deps;
  let inFlight: Promise<string> | null = null;
  /** Bumped by signOut(): a refresh that started before it must not write tokens back. */
  let signOuts = 0;

  async function readTokens(): Promise<StoredTokens | null> {
    const raw = await store.get<unknown>(TOKENS_STORAGE_KEY);
    const parsed = StoredTokensSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  // Error messages carry only the endpoint and status, never tokens, codes or bodies.
  async function callWorker(
    path: "/token" | "/refresh",
    body: TokenRequest | RefreshRequest,
  ): Promise<z.infer<typeof TokenResponseSchema>> {
    let res: Response;
    try {
      res = await fetchFn(`${workerUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        // Also covers reading the body below.
        signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
      });
    } catch {
      throw new AuthError("offline", `Auth worker ${path} unreachable`);
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch (e) {
      if (isAbortError(e)) throw new AuthError("offline", `Auth worker ${path} timed out`);
      json = undefined;
    }
    if (!res.ok) {
      if (res.status === 401) {
        const err = WorkerErrorSchema.safeParse(json);
        if (err.success && err.data.error === "reauth") {
          throw new AuthError("reauth", `Auth worker ${path} requires sign-in (401)`);
        }
      }
      throw new AuthError("upstream", `Auth worker ${path} failed (${res.status})`);
    }
    const parsed = TokenResponseSchema.safeParse(json);
    if (!parsed.success) {
      throw new AuthError("upstream", `Auth worker ${path} returned an invalid response (${res.status})`);
    }
    return parsed.data;
  }

  /** `startedAt` is `signOuts` as captured when getAccessToken was entered. */
  async function refresh(tokens: StoredTokens, startedAt: number): Promise<string> {
    try {
      const res = await callWorker("/refresh", { refreshToken: tokens.refreshToken });
      if (startedAt !== signOuts) throw new AuthError("signed-out", "Signed out during refresh");
      await store.set<StoredTokens>(TOKENS_STORAGE_KEY, {
        accessToken: res.accessToken,
        expiresAt: now() + res.expiresIn * 1000,
        refreshToken: res.refreshToken ?? tokens.refreshToken,
      });
      return res.accessToken;
    } catch (e) {
      if (e instanceof AuthError && e.kind === "reauth") await store.remove(TOKENS_STORAGE_KEY);
      throw e;
    }
  }

  return {
    async exchangeCode(code, codeVerifier, redirectUri) {
      const res = await callWorker("/token", { code, codeVerifier, redirectUri });
      if (!res.refreshToken) {
        throw new AuthError("upstream", "Auth worker /token returned no refresh token");
      }
      await store.set<StoredTokens>(TOKENS_STORAGE_KEY, {
        accessToken: res.accessToken,
        expiresAt: now() + res.expiresIn * 1000,
        refreshToken: res.refreshToken,
      });
    },

    async getAccessToken(forceRefresh = false) {
      if (inFlight) return inFlight;
      const startedAt = signOuts;
      const tokens = await readTokens();
      if (!tokens) throw new AuthError("signed-out", "Not signed in");
      // A sign-out while the store was being read: these tokens are already gone.
      if (startedAt !== signOuts) throw new AuthError("signed-out", "Signed out");
      if (!forceRefresh && tokens.expiresAt - EXPIRY_MARGIN_MS > now()) return tokens.accessToken;
      if (inFlight) return inFlight; // another caller started a refresh while we were reading the store
      const p = refresh(tokens, startedAt).finally(() => {
        inFlight = null;
      });
      inFlight = p;
      return p;
    },

    async isSignedIn() {
      return (await readTokens()) !== null;
    },

    async signOut() {
      signOuts++;
      // A refresh already past its check may still be writing tokens; let it land first.
      if (inFlight) await inFlight.catch(() => undefined);
      const tokens = await readTokens();
      if (tokens) {
        try {
          await fetchFn(REVOKE_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ token: tokens.refreshToken }),
            signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
          });
        } catch {
          // best effort
        }
      }
      await store.remove(TOKENS_STORAGE_KEY);
    },
  };
}
