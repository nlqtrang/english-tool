import { GOOGLE_CLIENT_ID, buildAuthUrl, createPkce, randomState, type AuthClient } from "@english-tool/core";

// The PKCE verifier and state live only for the redirect round trip (same tab).
const VERIFIER_KEY = "english-tool:oauth:verifier";
const STATE_KEY = "english-tool:oauth:state";
const RETURN_HASH_KEY = "english-tool:oauth:return";

/** Must match the Worker's redirect URI allowlist exactly. */
export function redirectUri(): string {
  return `${location.origin}/english-tool/`;
}

/**
 * Resolves after Preact has run its first effects (router hashchange listener, toast host).
 * Preact flushes effects after the next animation frame, or after 100 ms in a hidden tab.
 */
export function afterFirstPaint(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setTimeout(resolve, 0);
    };
    requestAnimationFrame(finish);
    setTimeout(finish, 150);
  });
}

export async function startSignIn(): Promise<void> {
  const { verifier, challenge } = await createPkce();
  const state = randomState();
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(RETURN_HASH_KEY, location.hash);
  location.assign(buildAuthUrl({ clientId: GOOGLE_CLIENT_ID, redirectUri: redirectUri(), state, codeChallenge: challenge }));
}

function takeSession(key: string): string | null {
  const value = sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  return value;
}

/** Back to the page the sign-in started from; the hash router only notices through hashchange. */
async function restoreHash(hash: string | null): Promise<void> {
  if (!hash || !hash.startsWith("#") || hash === location.hash) return;
  await afterFirstPaint();
  history.replaceState(history.state, "", `${location.pathname}${hash}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/**
 * Finishes the OAuth redirect: checks `state`, exchanges the code, and always strips the
 * query (code, state, scope…) from the URL and history before any network call.
 * Never logs or surfaces the code or state.
 */
export async function completeSignInFromUrl(auth: AuthClient): Promise<"none" | "signed-in" | "error"> {
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  const state = params.get("state");
  const error = params.get("error");
  if (code === null && state === null && error === null) return "none";

  history.replaceState(history.state, "", `${location.pathname}${location.hash}`);
  const expectedState = takeSession(STATE_KEY);
  const verifier = takeSession(VERIFIER_KEY);
  const returnHash = takeSession(RETURN_HASH_KEY);

  let result: "signed-in" | "error" = "error";
  if (error === null && code && state && verifier && expectedState && state === expectedState) {
    try {
      await auth.exchangeCode(code, verifier, redirectUri());
      result = "signed-in";
    } catch {
      result = "error";
    }
  }
  await restoreHash(returnHash);
  return result;
}
