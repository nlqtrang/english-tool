import { useEffect, useState } from "preact/hooks";
import { GOOGLE_CLIENT_ID, buildAuthUrl, createPkce, randomState, type AuthClient } from "@english-tool/core";
import { getSyncRunner } from "../sync/runner";

// The PKCE verifier and state live only for the redirect round trip (same tab).
const VERIFIER_KEY = "english-tool:oauth:verifier";
const STATE_KEY = "english-tool:oauth:state";
const RETURN_HASH_KEY = "english-tool:oauth:return";
const SESSION_KEYS = [VERIFIER_KEY, STATE_KEY, RETURN_HASH_KEY];

/** If the page is still here this long after `location.assign`, the navigation did not happen. */
const REDIRECT_STALL_MS = 10_000;
/** The longest "starting" may last when the sync runner never reports (e.g. its start failed). */
const START_SETTLE_MS = 8_000;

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

function clearSignInSession(): void {
  for (const key of SESSION_KEYS) sessionStorage.removeItem(key);
}

function takeSession(key: string): string | null {
  const value = sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  return value;
}

/** What came back from Google, with the values `startSignIn` kept for the check. */
interface Redirect {
  code: string | null;
  state: string | null;
  error: string | null;
  expectedState: string | null;
  verifier: string | null;
}

/**
 * Runs once, when this module loads, i.e. before the first render. On an OAuth redirect it
 * strips the query (code, state, scope…) from the URL and history and puts back the hash the
 * sign-in started from. Doing it before anything renders means the code never shows in a
 * rendered page, the right page shows from the first frame, and there is no later moment at
 * which restoring the hash could override a navigation the user made.
 * Without a redirect, values left by a sign-in abandoned on Google's page are removed.
 */
function takeRedirect(): Redirect | null {
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  const state = params.get("state");
  const error = params.get("error");
  if (code === null && state === null && error === null) {
    clearSignInSession();
    return null;
  }
  const returnHash = takeSession(RETURN_HASH_KEY);
  // The redirect URI has no hash, so normally there is none; never replace one that is there.
  const hash = location.hash || (returnHash?.startsWith("#") ? returnHash : "");
  history.replaceState(history.state, "", `${location.pathname}${hash}`);
  return { code, state, error, expectedState: takeSession(STATE_KEY), verifier: takeSession(VERIFIER_KEY) };
}

let pendingRedirect = takeRedirect();

/**
 * Where sign-in stands in this tab, so the UI never claims "signed out" before it knows:
 * - `redirecting`: `startSignIn` is on its way to Google.
 * - `exchanging`: back from Google; the code is being exchanged for tokens.
 * - `starting`: the sync runner has not reported the account state since the page loaded
 *   (or since the exchange); its status still holds the "signed-out" placeholder.
 * - `idle`: the sync status is authoritative.
 */
export type SignInPhase = "idle" | "redirecting" | "exchanging" | "starting";

// Set at load, so the very first render is already right.
let phase: SignInPhase = pendingRedirect ? "exchanging" : "starting";
const phaseListeners = new Set<(p: SignInPhase) => void>();

function setPhase(next: SignInPhase): void {
  if (next === phase) return;
  phase = next;
  for (const fn of [...phaseListeners]) fn(next);
}

export function useSignInPhase(): SignInPhase {
  const [value, setValue] = useState(phase);
  useEffect(() => {
    phaseListeners.add(setValue);
    setValue(phase); // it may have changed between the first render and this effect
    return () => {
      phaseListeners.delete(setValue);
    };
  }, []);
  return value;
}

// Back from Google's page restores this page from the back/forward cache, JS state included,
// without a reload. Any sign-in started from it was abandoned (a finished one comes back as a
// fresh load with the code), so its stored values go and the button works again.
window.addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  clearSignInSession();
  if (phase === "redirecting") setPhase("idle");
});

/** "starting" ends at the runner's next status report, or after a timeout. */
function settleWhenRunnerReports(): void {
  if (phase !== "starting") return;
  const runner = getSyncRunner();
  if (!runner) {
    setPhase("idle");
    return;
  }
  // Both are set before `settle` can run: subscribe never calls back synchronously.
  const settle = (): void => {
    clearTimeout(timer);
    unsubscribe();
    if (phase === "starting") setPhase("idle");
  };
  const unsubscribe = runner.subscribe(settle);
  const timer = setTimeout(settle, START_SETTLE_MS);
}

export async function startSignIn(): Promise<void> {
  setPhase("redirecting");
  try {
    const { verifier, challenge } = await createPkce();
    const state = randomState();
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    sessionStorage.setItem(STATE_KEY, state);
    sessionStorage.setItem(RETURN_HASH_KEY, location.hash);
    location.assign(buildAuthUrl({ clientId: GOOGLE_CLIENT_ID, redirectUri: redirectUri(), state, codeChallenge: challenge }));
  } catch (e) {
    clearSignInSession();
    setPhase("idle");
    throw e;
  }
  // A cancelled navigation (e.g. the user pressed Stop) leaves the page as it was. Only the
  // button comes back; the stored values stay in case Google's page still returns here.
  setTimeout(() => {
    if (phase === "redirecting") setPhase("idle");
  }, REDIRECT_STALL_MS);
}

/**
 * Finishes the OAuth redirect taken from the URL at load: checks `state` and exchanges the
 * code. Never logs or surfaces the code, state or verifier.
 */
export async function completeSignInFromUrl(auth: AuthClient): Promise<"none" | "signed-in" | "error"> {
  const redirect = pendingRedirect;
  pendingRedirect = null;
  if (!redirect) {
    settleWhenRunnerReports();
    return "none";
  }
  const { code, state, error, expectedState, verifier } = redirect;
  let result: "signed-in" | "error" = "error";
  if (error === null && code && state && verifier && expectedState && state === expectedState) {
    try {
      await auth.exchangeCode(code, verifier, redirectUri());
      result = "signed-in";
    } catch {
      result = "error";
    }
  }
  // The runner starts next; until it reports, the account state is still unknown.
  setPhase("starting");
  settleWhenRunnerReports();
  return result;
}
