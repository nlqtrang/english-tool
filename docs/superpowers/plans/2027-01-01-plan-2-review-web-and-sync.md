# Plan 2 — Review Web App, Google Drive Sync & Auth Worker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. This plan has an `## Execution Waves` section (skill `planning-parallel-waves`): tasks in one wave run in parallel worktrees.

**Goal:** A review web app (desktop + phone) with FSRS sessions and full card CRUD, synced with the extension through each user's own Google Drive `appDataFolder`, kept signed in by a free Cloudflare auth Worker.

**Architecture:** All sync, merge and auth logic lives in `packages/core` (environment-agnostic, `fetch`/storage/clock injected) and is shared by the web app and the extension. The Drive holds one JSON file; every device keeps a full local copy, and sync is pull → deterministic merge → apply locally → push if different. The auth Worker only exchanges auth codes and refreshes tokens (it holds the client secret); clients store their own refresh token and call Google Drive directly.

**Tech Stack:** TypeScript (strict), Vite + Preact (web), WXT (extension), Cloudflare Workers + wrangler (auth), zod, ts-fsrs, Google Drive API v3, Google OAuth 2.0 (authorization code + PKCE).

**Spec:** `docs/superpowers/specs/2027-01-01-english-tool-design.md` (sections 5.3–5.7 drive this plan).

**Builds on:** Plan 1 (`docs/superpowers/plans/2027-01-01-plan-1-core-and-extension-capture.md`) — core types, `CardRepository`, card service, lookup, backup, modes, schedule. **Follow-up:** Plan 3 — distribution (GitHub Pages deploy, Worker deploy via CI, release zip, README).

## Decisions taken with the owner (2027-01-01)

- **Drive layout:** one file `english-tool.json` in `appDataFolder` holding cards, sets, settings and the Gemini key. Pushes are debounced.
- **Merge:** per card. Content = last write wins on `updatedAt`. Each review direction's schedule is merged separately (later `lastReview` wins), and **reviews do not bump `updatedAt`**, so a review on the phone never erases an edit on the desktop. Contexts are unioned. Deletions are permanent (tombstone always wins). No review log; `types.ts` does not change.
- **Extension auth:** also uses the Worker for refresh tokens (one auth flow in core for both apps).
- **New dependency:** only `wrangler` (dev, in `apps/auth-worker`). Workers types come from `wrangler types`. The web app uses a hand-written IndexedDB wrapper and hash router — no other new libraries.

## Global Constraints

- **No automated tests** (CLAUDE.md). Every "verify" step is typecheck / lint / build, a throwaway script (never committed), or a `pnpm look` screenshot that the implementer opens and checks.
- All project files in English. UI copy in Vietnamese: rating buttons `Quên / Khó / Nhớ / Dễ`, toast `Đã lưu ✓`, other strings as given in the tasks.
- Dependencies: everything already in the workspace (`preact`, `vite`, `@preact/preset-vite`, `zod`, `ts-fsrs`, `typescript`, `eslint`, `playwright`) + `wrangler`. Anything else → ask first.
- `packages/core` never touches `chrome.*`, DOM, `window`, `sessionStorage`, or Worker globals. `crypto.subtle`/`crypto.getRandomValues`/`crypto.randomUUID` and `fetch` (injected) are allowed — they exist in all three runtimes.
- Validate every external payload with zod before use: Drive responses and file content, Worker requests and responses, Google token responses, runtime messages.
- Secrets — Gemini key, access/refresh tokens, auth codes, client secret — never appear in logs, error messages, URLs, or committed files. Tokens travel only in `Authorization: Bearer` headers or POST bodies. Revocation uses `POST https://oauth2.googleapis.com/revoke` with a form body, never `?token=`.
- OAuth scope: exactly `https://www.googleapis.com/auth/drive.appdata`.
- Web: Vite `base: "/english-tool/"`; mobile-first, touch targets ≥ 44 px, visible focus, `prefers-reduced-motion` respected; never render strings as raw HTML (`.claude/rules/web.md`).
- Worker: follow `.claude/rules/auth-worker.md` and the `workers-best-practices` skill.
- Extension changes: follow `.claude/rules/extension.md` (ask before new permissions — the ones in Task 11 are approved with this plan).
- The web app is fully usable **without signing in** (local IndexedDB only); sign-in only adds sync.

## Review Focus

No tests exist, so each line is checked by hand in the task named.

1. **Corrupt or unknown Drive file** (hand-edited, `version: 2` from a newer app, truncated upload) → sync stops with `bad-file` and shows "Lỗi đồng bộ: file trên Drive không đọc được"; neither the remote file nor local data is overwritten. *Task 3 script check.*
2. **Same entry created on two devices before syncing** (`establish|prove` saved offline on both) → exactly one card after sync, with both contexts; the same card reviewed on the phone and edited on the desktop → both the new schedule and the edit survive. *Task 2 script check.*
3. **Refresh token revoked or expired** (user removed access in Google account settings; Testing-mode 7-day expiry) → status shows "Cần đăng nhập lại", local data intact, no retry loop hammering the Worker. *Task 4 script, Task 10 and Task 11 manual.*
4. **First sign-in on a device that already has cards** (extension used before Plan 2, or web used offline) → union of both sides, nothing lost; settings from the remote win because the local side never synced. *Task 3 script, Task 11 manual.*
5. **Reviewing on a phone** (360 px wide, touch only) → every action reachable by a visible button ≥ 44 px; keyboard shortcuts never fire while typing in an input. *Task 7 and Task 8 screenshots with `--mobile`.*

---

## Coordination with Plan 1 (read before starting)

- Plan 1 is still running in the main worktree (`G:/work/english-tool`, branch `plan-1-core-and-extension-capture`). **Do not run Plan 2 there.**
- Plan 2 branch: `plan-2-review-web-sync`, created from the Plan 1 branch at `d12c4c9` (Plan 1 Task 9; any commit at or after `e406648`, the last core task, works) in a separate worktree: `git worktree add ../english-tool-plan2 -b plan-2-review-web-sync d12c4c9`. That worktree (`G:/work/english-tool-plan2`) is Plan 2's integration tree.
- **All of Plan 2 runs in worktrees, never in `G:/work/english-tool`.** The controller session either starts inside `G:/work/english-tool-plan2` or, if launched from `G:/work/english-tool`, first calls `EnterWorktree` with `path: "G:/work/english-tool-plan2"`. Single-task waves (0, 3, 4) run directly in the Plan 2 worktree.
- **Implementer worktrees (waves 1–2) are created by the controller with git, not with the Agent tool's `isolation: "worktree"`** (its base defaults to `origin/main`, which lacks Plan 1's core): `git worktree add ../english-tool-p2-t<N> -b p2-t<N> plan-2-review-web-sync` from the integration HEAD after the previous gate; pass the absolute path in the implementer brief; after the merge, `git worktree remove ../english-tool-p2-t<N>` and `git branch -d p2-t<N>`.
- Each new worktree needs its own `pnpm install`. Gitignored files are not copied: create `apps/auth-worker/.dev.vars` inside T5's worktree.
- **Dev-server ports** (only `5173` is a registered OAuth redirect URI): T7, T8 and T9 run `vite --port 5174`, `5175`, `5176` respectively (`pnpm --filter @english-tool/web dev -- --port <n> --strictPort`) and screenshot that port; T10 owns `5173`. IndexedDB is per origin, so ports never share data.
- `.claude/skills/planning-parallel-waves/` is untracked in the Plan 1 tree; it was copied into the Plan 2 worktree — commit it with the plan in Task 1.
- **Ownership until Task 11:** Plan 2 never writes `apps/extension/**`. Plan 1 (Tasks 7–12) never writes `packages/core/**`. If a Plan 1 review fix must touch core, note the commit so Plan 2 can cherry-pick it.
- **Before Task 11:** Plan 1 is merged into `main`, then rebase: `git rebase --onto main <plan-1 commit Plan 2 branched from> plan-2-review-web-sync` (needed if Plan 1 was squash-merged; a plain `git rebase main` is fine for a merge commit). On a `pnpm-lock.yaml` conflict, take either side and run `pnpm install` — never merge the lockfile by hand.

---

## File Structure

```
packages/core/src/
  auth/config.ts        # public constants: GOOGLE_CLIENT_ID, AUTH_WORKER_URL, WEB_APP_URL, DRIVE_FILE_NAME
  auth/wire.ts          # zod contract between clients and the Worker
  auth/errors.ts        # AuthError (shared by auth client and sync)
  auth/pkce.ts          # PKCE verifier/challenge, random state
  auth/url.ts           # Google authorization URL
  auth/client.ts        # AuthClient: code exchange, cached/refreshed access token, sign-out
  sync/types.ts         # SyncSnapshot, SyncFile, Stamped<T>, SyncMeta (+ zod schemas)
  sync/canonical.ts     # stable JSON for equality
  sync/merge.ts         # mergeSnapshots, mergeCard, identity dedupe — pure
  sync/local.ts         # readLocal / applyLocal over CardRepository
  sync/drive.ts         # DriveClient (Drive v3 REST)
  sync/sync.ts          # syncOnce orchestrator
  review/queue.ts       # buildQueue, ReviewFilter
  review/tags.ts        # cardTags (automatic tags)
  cards/edit.ts         # reviewCard, updateCardData, deleteCard, setCardSets
  cards/enrich.ts       # enrichAllPending (moved from the extension)
  cards/repository.ts   # + putMany, putSets (modify)
  cards/service.ts      # applyLookupLapse stops bumping updatedAt (modify)
apps/auth-worker/
  package.json  tsconfig.json  wrangler.jsonc  src/index.ts
apps/web/
  package.json  tsconfig.json  vite.config.ts  index.html
  src/main.tsx  src/router.ts  src/background.ts
  src/storage/idb.ts
  src/state/app.ts
  src/ui/{Layout.tsx, Field.tsx, Toast.tsx, shortcuts.ts, styles.css}
  src/pages/{Review.tsx, review.css, Cards.tsx, CardEdit.tsx, Add.tsx, Sets.tsx, Settings.tsx, cards.css}
  src/pages/settings/Account.tsx
  src/auth/signin.ts  src/sync/runner.ts
apps/extension/src/            # Task 11 only
  background/auth.ts  background/sync.ts  (+ modify background.ts, router.ts, messages.ts, enrich.ts)
  entrypoints/options/App.tsx  entrypoints/popup/App.tsx  wxt.config.ts
```

---

### Task 0: Accounts and keys (user action)

- [ ] **Step 1: Extension key.** Outside the repo: `openssl genrsa 2048 | openssl pkcs8 -topk8 -nocrypt -out english-tool-ext.pem`. Manifest `key` = `openssl rsa -in english-tool-ext.pem -pubout -outform DER | openssl base64 -A`. Extension ID = `openssl rsa -in english-tool-ext.pem -pubout -outform DER | sha256sum | head -c32 | tr 0-9a-f a-p`. Keep the `.pem` private (never commit).
- [ ] **Step 2: Google Cloud** (the same project for web and extension): enable **Google Drive API**; OAuth consent screen External, scope `drive.appdata`, then **Publish to Production** (non-sensitive scope; avoids 7-day refresh-token expiry — if Google demands verification, stay in Testing and add users as test users). Create one OAuth client of type **Web application** with redirect URIs `https://<extension-id>.chromiumapp.org/`, `http://localhost:5173/english-tool/`, `https://nlqtrang.github.io/english-tool/`. Note the client ID and secret.
- [ ] **Step 3: Cloudflare:** create a free account, note the `workers.dev` subdomain; Worker name will be `english-tool-auth`. Run `pnpm dlx wrangler login` once (after Task 1 installs wrangler: `pnpm --filter @english-tool/auth-worker exec wrangler login`).
- [ ] **Step 4:** Give the controller: client ID, extension ID, manifest `key`, Worker URL `https://english-tool-auth.<subdomain>.workers.dev`. The client secret is entered only with `wrangler secret put` (Task 5) — never pasted into chat or files.

---

### Task 1: Scaffold web + worker packages, shared auth contract (Wave 0, controller)

**Files:**
- Create: `apps/web/{package.json,tsconfig.json,vite.config.ts,index.html,src/main.tsx}` (stub rendering "English Tool"), `apps/auth-worker/{package.json,tsconfig.json,wrangler.jsonc,src/index.ts}` (stub returning 404), `packages/core/src/auth/{config.ts,wire.ts,errors.ts}`
- Modify: `packages/core/package.json` (subpath export), `packages/core/src/index.ts`, `eslint.config.js`, `.gitignore`, `pnpm-lock.yaml`

**Interfaces — Produces:**
```ts
// auth/config.ts — public values from Task 0 (not secrets)
export const GOOGLE_CLIENT_ID: string;
export const AUTH_WORKER_URL: string;          // no trailing slash
export const WEB_APP_URL = "https://nlqtrang.github.io/english-tool/";
export const DRIVE_FILE_NAME = "english-tool.json";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
// auth/wire.ts — Worker contract (POST JSON bodies)
export const TokenRequestSchema   // { code: string(1..2048), codeVerifier: string(43..128), redirectUri: string url }
export const RefreshRequestSchema // { refreshToken: string(1..2048) }
export const TokenResponseSchema  // { accessToken: string, expiresIn: number (seconds), refreshToken?: string }
export const WorkerErrorSchema    // { error: "reauth" | "bad-request" | "forbidden" | "upstream" }
export type TokenRequest, RefreshRequest, TokenResponse, WorkerError  // z.infer of each
// auth/errors.ts
export type AuthErrorKind = "signed-out" | "reauth" | "offline" | "upstream";
export class AuthError extends Error { constructor(public kind: AuthErrorKind, message: string) }
export function isAuthError(e: unknown): e is AuthError;
```
- Packages: `@english-tool/web` (scripts `dev: vite`, `build: vite build`, `typecheck: tsc --noEmit -p .`; deps `@english-tool/core`, `preact`, `zod`; dev `vite`, `@preact/preset-vite`, `typescript` at the versions the extension uses). `@english-tool/auth-worker` (scripts `dev: wrangler dev`, `deploy: wrangler deploy`, `build: wrangler deploy --dry-run --outdir dist`, `typecheck: wrangler types && tsc --noEmit -p .`; deps `@english-tool/core`, `zod`; dev `wrangler`, `typescript`).
- `packages/core/package.json` `exports` gains `"./auth/wire": "./src/auth/wire.ts"` so the Worker imports only the contract.

- [ ] **Step 1:** In the Plan 2 worktree (already created), commit this plan file and `.claude/skills/planning-parallel-waves/` first: `docs: plan 2 and parallel-waves skill`.
- [ ] **Step 2:** Write the files above. Web `tsconfig` extends the base; Worker `tsconfig` sets `lib: ["ES2022"]`, `types: ["./worker-configuration.d.ts"]` (generated by `wrangler types`). `wrangler.jsonc`: `name: "english-tool-auth"`, `main: "src/index.ts"`, a current `compatibility_date`, `vars: { GOOGLE_CLIENT_ID, ALLOWED_ORIGINS, ALLOWED_REDIRECT_URIS }` — `ALLOWED_ORIGINS` = `chrome-extension://<id>,http://localhost:5173,https://nlqtrang.github.io`; `ALLOWED_REDIRECT_URIS` = the three redirect URIs from Task 0.
- [ ] **Step 3:** `.gitignore` += `.wrangler/`, `worker-configuration.d.ts`. ESLint ignores += `**/.wrangler/**`, `**/worker-configuration.d.ts`. Append `auth/config`, `auth/wire` and `auth/errors` exports to `core/src/index.ts`.
- [ ] **Step 4:** One `pnpm install` (adds `wrangler`; workspace links). No task after this touches `package.json` or the lockfile.
- [ ] **Step 5: Verify** — `pnpm typecheck && pnpm lint && pnpm build` exit 0; `pnpm --filter @english-tool/web dev` serves `http://localhost:5173/english-tool/` showing "English Tool".
- [ ] **Step 6: Commit** — `chore: scaffold web app and auth worker packages`.

---

### Task 2: Core sync model and merge

**Files:** Create `packages/core/src/sync/{types.ts,canonical.ts,merge.ts,local.ts}`; modify `cards/repository.ts`, `core/src/index.ts` (append)

**Interfaces — Produces:**
```ts
// sync/types.ts
export interface Stamped<T> { value: T; updatedAt: number }
export interface SyncSnapshot {
  cards: Record<string, Card>; sets: Record<string, CardSet>;
  settings: Stamped<Settings>; geminiKey: Stamped<string | null>;
}
export interface SyncFile extends SyncSnapshot { version: 1; writtenAt: number }
export const SyncFileSchema: z.ZodType<SyncFile>;           // reuses CardSchema, CardSetSchema, SettingsSchema
export interface SyncMeta {
  fileId: string | null;
  lastSynced: { settings: Stamped<Settings>; geminiKey: Stamped<string | null> } | null;
  lastSyncAt: number | null;
  lastError: SyncErrorKind | null;
}
export type SyncErrorKind = "signed-out" | "reauth" | "offline" | "drive-error" | "bad-file";
export const SYNC_META_KEY = "sync:meta:v1";
export const EMPTY_SNAPSHOT: SyncSnapshot;                   // stamps 0, DEFAULT_SETTINGS, key null
// sync/canonical.ts
export function canonicalJson(value: unknown): string;       // object keys sorted recursively
// sync/merge.ts
export function mergeCard(a: Card, b: Card): Card;
export function mergeSnapshots(a: SyncSnapshot, b: SyncSnapshot): SyncSnapshot;
// sync/local.ts
export interface LocalSide { repo: CardRepository; getGeminiKey(): Promise<string | null>; setGeminiKey(k: string | null): Promise<void> }
export function readLocal(side: LocalSide, meta: SyncMeta, now: number): Promise<SyncSnapshot>;
export function applyLocal(side: LocalSide, merged: SyncSnapshot): Promise<number>;   // returns cards changed
// repository.ts additions
putMany(cards: Card[]): Promise<void>;   putSets(sets: CardSet[]): Promise<void>;     // one read + one write each
```

- [ ] **Step 1: `mergeCard(a, b)`** — must be commutative, idempotent and associative:
  - Either side has `deletedAt` → result is the tombstone (both deleted → smaller `deletedAt`, tie → smaller `canonicalJson`).
  - Otherwise base = larger `updatedAt`; tie → smaller `canonicalJson` of the card **without** `schedules`, `lastLookupLapseDay`, `contexts`.
  - `contexts` = union by `sentence`, sorted by `seenAt` ascending (tie → `sentence`).
  - `schedules.recognition` = `pickSchedule(a, b)`: larger `lastReview` (null lowest), tie → larger `reps`, tie → smaller `canonicalJson`. `production`: null if both null, the non-null one if one is null, else `pickSchedule`.
  - `lastLookupLapseDay` = the larger string (null lowest). `updatedAt` = max.
- [ ] **Step 2: `mergeSnapshots`** — cards: union of ids, `mergeCard` on collisions, then **identity dedupe**: among non-deleted `complete` cards with equal `cardKey(headword, senseKey)`, the survivor is the smallest `createdAt` (tie → smaller `id`); fold every other card into it with the same field rules as `mergeCard` (contexts union, `setIds` union, `productive` OR, schedules by `pickSchedule`), survivor `updatedAt` = max of the group; losers become tombstones with `deletedAt = updatedAt = survivor.updatedAt`. Sets: union, tombstone wins, else larger `updatedAt`, tie → `canonicalJson`. `settings` and `geminiKey`: larger `updatedAt`; tie → for `geminiKey` non-null wins, then smaller `canonicalJson`.
- [ ] **Step 3: `readLocal`** — cards/sets from the repo. Settings stamp: if `meta.lastSynced` exists and `canonicalJson(current) === canonicalJson(lastSynced.settings.value)` → reuse the old stamp; if it differs → `{ value: current, updatedAt: now }`; if never synced → `updatedAt: 0` (remote wins on a fresh device — Review Focus #4). Same rule for the Gemini key. (This detects settings changes without touching any caller of `putSettings`.)
- [ ] **Step 4: `applyLocal`** — re-read each affected card and write `mergeCard(current, incoming)` (so a card saved while sync was running is not lost), collected into one `putMany`; same for sets with `putSets`; write settings/key only if they differ.
- [ ] **Step 5: Verify** — `pnpm typecheck && pnpm lint`. Throwaway script with two `memoryStore()` repos: (a) both save `establish|prove` with different sentences → after `mergeSnapshots` one live card with 2 contexts, one tombstone; (b) A rates recognition `good`, B edits `meaningVi` later → merged card has both; (c) `merge(x, x)` equals `x`, `merge(a, b)` equals `merge(b, a)` by `canonicalJson`; (d) A deletes, B edits later → tombstone. Review Focus #2. Delete the script.
- [ ] **Step 6: Commit** — `feat(core): sync snapshot model and deterministic merge`.

---

### Task 3: Drive client and sync orchestrator

**Files:** Create `packages/core/src/sync/{drive.ts,sync.ts}`; modify `core/src/index.ts` (append)

**Interfaces:**
- Consumes: Task 2 (everything); `isAuthError` from `auth/errors.ts` (Task 1) to classify what the injected `getAccessToken` throws.
- Produces:
```ts
// drive.ts
export interface DriveFileRef { id: string; version: number }
export interface DriveClient {
  find(name: string): Promise<DriveFileRef | null>;
  download(id: string): Promise<unknown>;                 // parsed JSON; throws DriveError("not-found") on 404
  create(name: string, body: string): Promise<DriveFileRef>;
  update(id: string, body: string): Promise<DriveFileRef>;
}
export class DriveError extends Error { constructor(public kind: "not-found" | "unauthorized" | "offline" | "http", message: string) }
export function createDriveClient(fetchFn: typeof fetch, getAccessToken: (forceRefresh?: boolean) => Promise<string>): DriveClient;
// sync.ts
export interface SyncDeps { local: LocalSide; kv: KeyValueStore; drive: DriveClient; now: () => number }
export type SyncResult = { ok: true; cardsChanged: number; pushed: boolean } | { ok: false; error: SyncErrorKind };
export function syncOnce(deps: SyncDeps): Promise<SyncResult>;
export function readSyncMeta(kv: KeyValueStore): Promise<SyncMeta>;
```

- [ ] **Step 1: Drive client** (all requests with `Authorization: Bearer <token>`; responses validated with zod; `version` arrives as a string — coerce):
  - `find`: `GET https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='<name>'&fields=files(id,version)`.
  - `download`: `GET https://www.googleapis.com/drive/v3/files/<id>?alt=media`.
  - `create`: `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,version` with metadata `{ name, parents: ["appDataFolder"] }` + JSON media part.
  - `update`: `PATCH https://www.googleapis.com/upload/drive/v3/files/<id>?uploadType=media&fields=id,version`.
  - 401 → call `getAccessToken(true)` once and retry; second 401 → `DriveError("unauthorized")`. `TypeError` from fetch → `offline`. Error messages carry status + endpoint name only, never headers or bodies.
- [ ] **Step 2: `syncOnce`** — (1) meta; locate the file (cached `fileId`, on `not-found` clear it and `find`); (2) download and parse with `SyncFileSchema` — **on failure return `bad-file` and write nothing anywhere** (Review Focus #1); (3) `readLocal` → `mergeSnapshots(local, remote ?? EMPTY_SNAPSHOT)` → `applyLocal`; (4) push (`create` or `update`, `writtenAt = now()`) only if there was no remote file or `canonicalJson` of the merged snapshot differs from the remote snapshot; (5) if the pushed `version` is not the pulled `version + 1`, another device wrote in between → run steps 2–5 once more (max 2 rounds); (6) save meta (`fileId`, `lastSynced` = merged settings/key stamps, `lastSyncAt`, `lastError`). Map errors: `AuthError("signed-out"|"reauth")` → same kind; `unauthorized` → `reauth`; `offline` → `offline`; anything else → `drive-error`. Never throws.
- [ ] **Step 3: Verify** — `pnpm typecheck && pnpm lint`. Throwaway script with an in-memory fake `DriveClient` and two local sides: device A syncs 3 cards (creates file); device B with 2 other cards and custom settings syncs → B has 5 cards and A's settings (Review Focus #4); A syncs → 5 cards; a third sync on both pushes nothing. Replace the fake file content with `{"version":2}` → `bad-file`, local card count unchanged, fake file unchanged (Review Focus #1). Delete the script.
- [ ] **Step 4: Commit** — `feat(core): Google Drive client and sync orchestrator`.

---

### Task 4: Core auth client

**Files:** Create `packages/core/src/auth/{pkce.ts,url.ts,client.ts}`; modify `core/src/index.ts` (append)

**Interfaces:**
- Consumes: `auth/wire.ts`, `auth/config.ts`, `auth/errors.ts` (Task 1).
- Produces:
```ts
// pkce.ts
export function createPkce(): Promise<{ verifier: string; challenge: string }>;   // 64-char verifier, S256, base64url
export function randomState(): string;                                             // 32 bytes base64url
// url.ts
export function buildAuthUrl(p: { clientId: string; redirectUri: string; state: string; codeChallenge: string }): string;
// client.ts
export interface StoredTokens { accessToken: string; expiresAt: number; refreshToken: string }
export const TOKENS_STORAGE_KEY = "secret:oauth";
export interface AuthClientDeps { fetchFn: typeof fetch; workerUrl: string; store: KeyValueStore; now: () => number }
export interface AuthClient {
  exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<void>;
  getAccessToken(forceRefresh?: boolean): Promise<string>;   // throws AuthError
  isSignedIn(): Promise<boolean>;
  signOut(): Promise<void>;
}
export function createAuthClient(deps: AuthClientDeps): AuthClient;
```

- [ ] **Step 1:** `buildAuthUrl` → `https://accounts.google.com/o/oauth2/v2/auth` with `response_type=code`, `scope=DRIVE_SCOPE`, `access_type=offline`, `prompt=consent` (always returns a refresh token), `code_challenge_method=S256`, `client_id`, `redirect_uri`, `state`, `code_challenge`.
- [ ] **Step 2:** `exchangeCode` → `POST ${workerUrl}/token` (`TokenRequest`), response parsed with `TokenResponseSchema`; missing `refreshToken` → `AuthError("upstream")`. Stores `StoredTokens` with `expiresAt = now + expiresIn*1000`.
- [ ] **Step 3:** `getAccessToken` — no stored tokens → `signed-out`. Returns the cached token unless `forceRefresh` or `expiresAt - 60_000 <= now`; then `POST ${workerUrl}/refresh`. Worker `{ error: "reauth" }` (HTTP 401) → **delete stored tokens** and throw `reauth` (so callers stop retrying — Review Focus #3). Concurrent callers share one in-flight refresh (promise held on the client instance, not at module level).
- [ ] **Step 4:** `signOut` → best-effort `POST https://oauth2.googleapis.com/revoke` with form body `token=<refreshToken>` (errors ignored), then always remove `TOKENS_STORAGE_KEY`.
- [ ] **Step 5: Verify** — `pnpm typecheck && pnpm lint`. Throwaway script with a fake `fetchFn`: expired token → one refresh call even with 3 parallel `getAccessToken()`; refresh answering 401 `{error:"reauth"}` → `AuthError("reauth")`, store emptied, next call throws `signed-out` without any fetch. Delete the script.
- [ ] **Step 6: Commit** — `feat(core): OAuth PKCE helpers and auth client`.

---

### Task 5: Auth Worker

**Files:** Modify `apps/auth-worker/src/index.ts` (may split into `src/google.ts`, `src/cors.ts`)

**Interfaces:**
- Consumes: `@english-tool/core/auth/wire` (Task 1).
- Produces: `POST /token` (`TokenRequest` → `TokenResponse`), `POST /refresh` (`RefreshRequest` → `TokenResponse` without `refreshToken`), `OPTIONS` preflight for both; errors as `WorkerError`. Env: `GOOGLE_CLIENT_ID`, `ALLOWED_ORIGINS`, `ALLOWED_REDIRECT_URIS` (vars), `GOOGLE_CLIENT_SECRET` (secret).

- [ ] **Step 1:** Load the `workers-best-practices` skill and follow it.
- [ ] **Step 2:** Request guard, in order: `Origin` not in `ALLOWED_ORIGINS` → 403 `forbidden` with no CORS headers; method/path unknown → 404; body over 8 KB or not valid per schema → 400 `bad-request`; `/token` with `redirectUri` not in `ALLOWED_REDIRECT_URIS` → 400 `bad-request`. CORS headers echo the allowed origin only, `Vary: Origin`; every response `Cache-Control: no-store`.
- [ ] **Step 3:** Upstream `POST https://oauth2.googleapis.com/token` (form body): `/token` sends `grant_type=authorization_code, code, code_verifier, redirect_uri, client_id, client_secret`; `/refresh` sends `grant_type=refresh_token, refresh_token, client_id, client_secret`. Parse Google's JSON with zod. Google `error: "invalid_grant"` → 401 `reauth`; other 4xx → 400 `bad-request`; 5xx / network → 502 `upstream`. Log only `route + upstream status + Google error code`; never the body, code, tokens or secret.
- [ ] **Step 4: Verify** — `pnpm typecheck && pnpm lint && pnpm build`. Create `apps/auth-worker/.dev.vars` (gitignored) with `GOOGLE_CLIENT_SECRET`, run `pnpm --filter @english-tool/auth-worker dev`; with `curl`: no `Origin` → 403; allowed origin + bad body → 400; `/refresh` with a fake token → 401 `{"error":"reauth"}`; preflight returns the origin, not `*`. Then **user** runs `wrangler secret put GOOGLE_CLIENT_SECRET` and `pnpm --filter @english-tool/auth-worker run deploy`; repeat the 403 check against `AUTH_WORKER_URL`.
- [ ] **Step 5: Commit** — `feat(auth-worker): token exchange and refresh endpoints`.

---

### Task 6: Core review queue, tags, card editing, shared enrichment

**Files:** Create `packages/core/src/review/{queue.ts,tags.ts}`, `packages/core/src/cards/{edit.ts,enrich.ts}`; modify `cards/service.ts`, `core/src/index.ts` (append)

**Interfaces — Produces:**
```ts
// review/tags.ts
export function cardTags(card: Card): string[];
// "source:<hostname>" | "source:pdf" (sourceUrl contains "pdf-viewer.html") | "source:manual" (empty sourceUrl),
// "register:<register>" (data?.register ?? "unclassified"), "kind:<kind>", "saved:<YYYY-MM>" (local, createdAt)
// review/queue.ts
export type ReviewFilter = { kind: "all" } | { kind: "set"; setId: string } | { kind: "tag"; tag: string };
export interface QueueItem { cardId: string; direction: Direction; due: number }
export function buildQueue(cards: Card[], filter: ReviewFilter, now: number): QueueItem[];
// cards/edit.ts
export type CardDataPatch = Partial<Pick<LookupResult,
  "meaningVi" | "definitionEn" | "contextMeaningVi" | "contextDefinitionEn" | "ipa" | "partOfSpeech" | "register">>;
export function reviewCard(repo: CardRepository, id: string, direction: Direction, rating: Rating, now: number): Promise<Card>;
export function updateCardData(repo: CardRepository, id: string, patch: CardDataPatch, now: number): Promise<Card>;
export function deleteCard(repo: CardRepository, id: string, now: number): Promise<void>;
export function setCardSets(repo: CardRepository, id: string, setIds: string[], now: number): Promise<Card>;
// cards/enrich.ts
export function enrichAllPending(repo: CardRepository, deps: LookupDeps, now: number): Promise<number>;   // same signature as Plan 1 Task 8
```

- [ ] **Step 1:** `buildQueue`: non-deleted, `status === "complete"`, matching the filter; one item per due direction — `recognition` always, `production` only when `productive && production !== null`; sorted by `due` ascending, tie → `cardId`.
- [ ] **Step 2:** `reviewCard` rates the chosen schedule and **does not change `updatedAt`** (merge contract, Task 2). `updateCardData` requires `data !== null`, bumps `updatedAt`. `deleteCard` sets `deletedAt = updatedAt = now`. `setCardSets` dedupes ids, bumps `updatedAt`.
- [ ] **Step 3:** In `service.ts`, `applyLookupLapse` stops setting `updatedAt` (it is a review, not an edit).
- [ ] **Step 4:** `enrichAllPending` has the exact semantics of Plan 1 Task 8: pending cards oldest first, max 20 per run, lookup with the latest context, `enrichPending` on success, stop the run on `quota`/`offline`. (The extension switches to it in Task 11.)
- [ ] **Step 5: Verify** — `pnpm typecheck && pnpm lint`. Throwaway script: a productive card due in both directions yields 2 queue items, a non-productive one yields 1; `reviewCard` leaves `updatedAt` unchanged. Delete the script.
- [ ] **Step 6: Commit** — `feat(core): review queue, automatic tags and card editing`.

---

### Task 7: Web app shell

**Files:** Create `apps/web/src/{router.ts,background.ts}`, `src/storage/idb.ts`, `src/state/app.ts`, `src/ui/{Layout.tsx,Field.tsx,Toast.tsx,shortcuts.ts,styles.css}`, `src/pages/Settings.tsx`, stub pages `src/pages/{Review.tsx,Cards.tsx,CardEdit.tsx,Add.tsx,Sets.tsx}` and `src/pages/settings/Account.tsx` (each renders its title only); modify `src/main.tsx`

**Interfaces — Produces:**
```ts
// storage/idb.ts
export function idbStore(dbName: string): KeyValueStore;      // one object store "kv"; values structured-cloned
// state/app.ts
export interface App {
  repo: CardRepository; kv: KeyValueStore; lookupDeps: LookupDeps; now: () => number;
  changed(): void;                                  // call after every local mutation
  subscribe(fn: () => void): () => void;            // fired by changed()
}
export function createApp(): Promise<App>;          // idbStore("english-tool"); fetchFn = fetch.bind(globalThis)
export function useApp(): App;
export function useData(): { cards: Card[]; sets: CardSet[]; settings: Settings; geminiKey: string | null };  // re-reads on changed()
export const GEMINI_KEY = "secret:geminiKey";
// router.ts
export type Route =
  | { page: "review"; filter: ReviewFilter } | { page: "cards" } | { page: "card"; id: string }
  | { page: "add" } | { page: "sets" } | { page: "settings" };
export function parseHash(hash: string): Route;     // "#/review?set=<id>" | "#/review?tag=<tag>" | "#/cards" | "#/cards/<id>" | "#/add" | "#/sets" | "#/settings"; default review/all
export function href(route: Route): string;
export function useRoute(): Route;
// ui/shortcuts.ts
export function useShortcuts(map: Record<string, () => void>, enabled?: boolean): void;   // keyed by KeyboardEvent.key; ignores events from input/textarea/select/[contenteditable] and Ctrl/Meta/Alt combos
// ui/Field.tsx
export function Field(props: { id: FieldId; card: Card }): JSX.Element | null;   // latest context = contexts.at(-1)
// ui/Toast.tsx
export function showToast(text: string): void;
// background.ts — stub `export function startBackground(app: App): void {}`; Task 10 fills it
```

- [ ] **Step 1:** `main.tsx`: `createApp()` → render `<Layout>` with the page for `useRoute()` → `startBackground(app)`. Layout: top bar "English Tool" + sync status slot (empty until Task 10); nav (bottom bar on < 640 px, side on wider) with Ôn tập / Thẻ / Thêm / Bộ thẻ / Cài đặt.
- [ ] **Step 2:** `Field` renders the same field set as the extension popup: register as emoji + label (🗣 Thông dụng · 📝 Trang trọng · 🎓 Học thuật · Chưa phân loại), senses with their synonyms, 🔊 plays `data.audioUrl` else `speechSynthesis` (`en-US`), `contextSentence` shows the sentence + source title, linked only when the URL is `http(s):`.
- [ ] **Step 3:** `Settings.tsx` sections: **Hiển thị** (Đầy đủ / Ngắn gọn → `settings.displayMode`); **Gemini key** (password input, Lưu, "Lấy key miễn phí" → `https://aistudio.google.com/app/apikey`, 3-step guide, status from a test `lookup` of `hello`); **Tài khoản Google** (renders `<Account />`); **Sao lưu** (Xuất / Nhập `.json` via `exportBackup`/`importBackup`, shows counts); **Phím tắt** (the table in Task 8). Every save calls `app.changed()`.
- [ ] **Step 4: Verify** — `pnpm typecheck && pnpm lint && pnpm build`; with the dev server on port 5174: `pnpm look http://localhost:5174/english-tool/#/settings shots/p2-t7.png` and `... shots/p2-t7-m.png --mobile`; open both: nav usable at 360 px, targets ≥ 44 px, focus ring visible (Review Focus #5). Reload after changing display mode → value persisted.
- [ ] **Step 5: Commit** — `feat(web): app shell, storage, routing and settings`.

---

### Task 8: Web review session

**Files:** Modify `apps/web/src/pages/Review.tsx`; create `src/pages/review.css` (+ small components under `src/pages/review/` if needed)

**Interfaces:**
- Consumes: `buildQueue`, `ReviewFilter`, `reviewCard`, `setProductive`, `MODES`, `Direction`, `Rating` (core); `useApp`, `useData`, `useRoute`, `href`, `Field`, `useShortcuts` (Task 7).

- [ ] **Step 1:** Start screen: due count per filter; choose Tất cả / a set / an automatic tag (`cardTags`); "Bắt đầu". The queue is built once at start.
- [ ] **Step 2:** Card: front = `MODES[mode].front[shownDirection]`, back = `MODES[mode].back[shownDirection]`, where `shownDirection` is the item's direction, swapped when the session is flipped (**flip is display-only**: the rating still goes to `item.direction`). The back shows 4 buttons `Quên / Khó / Nhớ / Dễ`. After rating, if the new `due <= now + 10 min`, append the item to the end of the session queue. End screen: "Xong! Hết thẻ đến hạn 🎉" + counts per rating.
- [ ] **Step 3:** Buttons and shortcuts (also listed on the Settings page):

| Action | Key | Button |
|---|---|---|
| Show back | `Space` / `Enter` | "Xem mặt sau" |
| Quên / Khó / Nhớ / Dễ | `1` / `2` / `3` / `4` | the 4 rating buttons |
| Flip direction (session) | `D` | "Đảo chiều" |
| Full / compact (saved to settings) | `M` | "Đầy đủ / Ngắn gọn" |
| Toggle "Muốn dùng được từ này" | `P` | toggle |
| Play audio | `R` | 🔊 |
| Edit this card | `E` | "Sửa" → `#/cards/<id>` |

- [ ] **Step 4: Verify** — `pnpm build`; import a backup with a few due cards (export one from the extension, or craft one with a throwaway script), then `pnpm look "http://localhost:5175/english-tool/#/review" shots/p2-t8.png` and `--mobile`; open both: front/back correct for both modes; flip shows the Vietnamese front. Manually: keys 1–4 rate, typing nothing in inputs triggers shortcuts, rated card's schedule changed and `updatedAt` did not.
- [ ] **Step 5: Commit** — `feat(web): spaced-repetition review session`.

---

### Task 9: Web card, set and add-entry management

**Files:** Modify `apps/web/src/pages/{Cards.tsx,CardEdit.tsx,Add.tsx,Sets.tsx}`; create `src/pages/cards.css`

**Interfaces:**
- Consumes: `updateCardData`, `deleteCard`, `setCardSets`, `setProductive`, `cardTags`, `enrichAllPending` (Task 6); `lookup`, `saveCapture`, `createSet`, `renameSet`, `deleteSet` (Plan 1 core); Task 7 shell.

- [ ] **Step 1: Cards** — list of non-deleted cards, newest first: headword, register emoji, `meaningVi`, "Đang chờ" badge for pending, next due date. Search box (`/` focuses it; matches headword or `meaningVi`, case-insensitive), filter by set or tag. `J`/`K` move selection, `Enter` opens.
- [ ] **Step 2: CardEdit** — editable `meaningVi`, `definitionEn`, `contextMeaningVi`, `contextDefinitionEn`, `ipa`, `partOfSpeech`, `register` → `updateCardData`; toggle "Muốn dùng được từ này"; set checkboxes → `setCardSets`; contexts listed read-only; "Xoá thẻ" (confirm) → `deleteCard`. Pending cards: read-only notice "Đang chờ tra nghĩa" + delete only. `Ctrl+S`/button saves.
- [ ] **Step 3: Add** — input "Từ / cụm từ / câu" (≤ `MAX_SELECTION`) + optional "Câu ngữ cảnh"; "Tra" shows the lookup with `Field`s (full mode), "Lưu" calls `saveCapture` with context `{ sentence: context || text, formSeen: text, sourceUrl: "", sourceTitle: "Thêm thủ công", seenAt: now }` into the active set. If lookup throws, save with `result: null` (pending) and show `Đã lưu ✓ — sẽ tra nghĩa sau`. The Add page calls `enrichAllPending` on mount (Task 10 also runs it on start and after each sync).
- [ ] **Step 4: Sets** — list with card counts; create (`N`), rename inline, delete (confirm), "Bộ đang dùng" radio (`settings.activeSetId`; an id of a deleted set counts as none), "Ôn bộ này" → `#/review?set=<id>`.
- [ ] **Step 5: Verify** — `pnpm build`; dev server on port 5176; screenshots of `#/cards`, `#/cards/<id>`, `#/add` (after looking up `establish` with context "The study establishes a clear link between sleep and memory.") and `#/sets`, desktop + `--mobile`; open them. Manually with no Gemini key: Add still returns a fallback result — if `translate.googleapis.com` rejects the web origin (CORS), report it to the user; do not add a proxy.
- [ ] **Step 6: Commit** — `feat(web): card, set and add-entry management`.

---

### Task 10: Web sign-in and sync

**Files:** Create `apps/web/src/auth/signin.ts`, `src/sync/runner.ts`; modify `src/background.ts`, `src/pages/settings/Account.tsx`, `src/ui/Layout.tsx` (status slot only)

**Interfaces:**
- Consumes: `createAuthClient`, `createPkce`, `randomState`, `buildAuthUrl`, `GOOGLE_CLIENT_ID`, `AUTH_WORKER_URL` (Task 4/1); `createDriveClient`, `syncOnce`, `readSyncMeta` (Task 3); `App` (Task 7). Needs the Worker deployed (Task 5) for its verify step.
- Produces:
```ts
// auth/signin.ts
export function startSignIn(): Promise<void>;                       // PKCE + state → sessionStorage → location.assign(buildAuthUrl(...))
export function completeSignInFromUrl(auth: AuthClient): Promise<"none" | "signed-in" | "error">;
// sync/runner.ts
export type SyncStatus = { state: "signed-out" } | { state: "syncing" } | { state: "ok"; at: number } | { state: "error"; error: SyncErrorKind };
export interface SyncRunner { syncNow(): Promise<void>; status(): SyncStatus; subscribe(fn: (s: SyncStatus) => void): () => void; signOut(): Promise<void> }
export function createSyncRunner(app: App, auth: AuthClient): SyncRunner;
export function useSyncStatus(): SyncStatus;
```

- [ ] **Step 1:** Redirect URI = `location.origin + "/english-tool/"`. `completeSignInFromUrl`: if the query has `code`/`state` (or `error`), compare `state` with the stored one, call `exchangeCode`, clear sessionStorage, and **always** strip the query with `history.replaceState` so the code never stays in the URL or history.
- [ ] **Step 2:** Runner: one sync in flight at a time; triggers — after sign-in, on start when signed in, 5 s after the last `app.changed()`, on `visibilitychange` → visible, on `online`. A `changed()` during a sync schedules one more run. `reauth`/`signed-out` → stop scheduling until the user signs in again (Review Focus #3). Run `enrichAllPending` on start; after a sync that changed cards, call `app.changed()` and `enrichAllPending` again.
- [ ] **Step 3:** `Account.tsx`: signed out → "Đăng nhập với Google" + one line "Đồng bộ thẻ qua Google Drive của bạn"; signed in → last sync time, "Đồng bộ ngay", "Đăng xuất". Layout status: "Đã đồng bộ · <relative time>" / "Đang đồng bộ…" / "Chưa đăng nhập" / "Cần đăng nhập lại" / "Lỗi đồng bộ".
- [ ] **Step 4: Verify** — `pnpm typecheck && pnpm lint && pnpm build`; in a real browser at `http://localhost:5173/english-tool/`: sign in → URL has no `code`; status OK; add a card → within ~5 s Drive file updated (check via a second browser profile signing in → card appears). Remove the app in Google Account → Security → third-party access, then "Đồng bộ ngay" → "Cần đăng nhập lại", cards still present, no repeated Worker calls in DevTools Network. Screenshot the status bar.
- [ ] **Step 5: Commit** — `feat(web): Google sign-in and Drive sync`.

---

### Task 11: Extension sign-in and sync (after Plan 1 is merged)

**Files:** Create `apps/extension/src/background/{auth.ts,sync.ts}`; modify `wxt.config.ts`, `src/entrypoints/background.ts`, `src/background/router.ts`, `src/background/enrich.ts`, `src/messages.ts`, `src/entrypoints/options/App.tsx`, `src/entrypoints/popup/App.tsx`

**Interfaces:**
- Consumes: Tasks 3, 4, 6 (core), Task 5 (deployed Worker), Plan 1 Tasks 7–11 as merged.
- Produces: messages `auth-status` → `{ signedIn: boolean; lastSyncAt: number | null; lastError: SyncErrorKind | null }`, `sign-in`, `sign-out`, `sync-now` (each returns the same status shape).

- [ ] **Step 1: Manifest** (approved with this plan): `key` from Task 0; permission `identity` (for `launchWebAuthFlow`). Drive, revoke and Worker origins are already covered by Plan 1's `host_permissions: ["<all_urls>"]`; if that was narrowed, add exactly `https://www.googleapis.com/*`, `https://oauth2.googleapis.com/*`, `${AUTH_WORKER_URL}/*`. Rebuild and confirm the extension ID equals the one in Task 0.
- [ ] **Step 2: `auth.ts`** — `signIn()`: `redirectUri = browser.identity.getRedirectURL()`, PKCE + state, `launchWebAuthFlow({ url, interactive: true })`, check `state`, `exchangeCode`. Tokens live in `browser.storage.local` under `TOKENS_STORAGE_KEY` (storage already locked to trusted contexts by Plan 1). The `AuthClient` is created per use — no module-level state.
- [ ] **Step 3: `sync.ts`** — `scheduleSync()` creates alarm `sync-push` with `delayInMinutes: 0.5` (re-creating it debounces); alarm `sync-pull` every 15 min; sync on `runtime.onStartup`. `LocalSide` uses the Plan 1 repository and `GEMINI_KEY_STORAGE_KEY`. Router calls `scheduleSync()` after every mutating request (save, set-productive, settings, sets, import, set-gemini-key). `reauth`/`signed-out` → skip syncing until signed in.
- [ ] **Step 4:** Replace the body of `background/enrich.ts` with core `enrichAllPending` (keep its exported name so callers don't change); run it after each sync that changed cards.
- [ ] **Step 5: UI** — options page gets a first section **Tài khoản Google** (status, Đăng nhập / Đăng xuất, Đồng bộ ngay, last sync time, error text). Toolbar popup "Ôn tập" becomes enabled and opens `WEB_APP_URL` in a new tab.
- [ ] **Step 6: Verify** — `pnpm typecheck && pnpm lint && pnpm build`. Load the built extension with existing local cards, sign in → union with the web's cards on both sides (Review Focus #4). Save a word with `Alt+Shift+S` → after ~30 s it appears in the web app after "Đồng bộ ngay"; review it on the web (`--mobile` screenshot) → after the extension's next sync its recognition schedule matches. Revoke access → options page shows "Cần đăng nhập lại" (Review Focus #3). Screenshot the options page.
- [ ] **Step 7: Commit** — `feat(extension): Google sign-in and Drive sync`.

---

### Task 12: Final pass

- [ ] **Step 1:** Grep the diff since the Plan 2 base for forbidden patterns: `innerHTML`, `dangerouslySetInnerHTML`, `insertAdjacentHTML`, `?key=`, `token=` inside a URL string, `console.*` calls that reference token/key/code/secret variables, `any`, `as unknown as`. None allowed. Confirm `.dev.vars`, `.pem` and `worker-configuration.d.ts` are not tracked.
- [ ] **Step 2: Verify** — `pnpm typecheck && pnpm lint && pnpm build` exit 0; walk Review Focus #1–#5 once more on the built extension + web app (dev server) and record the results in the commit message / PR description.
- [ ] **Step 3: Commit** — `chore: plan 2 final pass`.

---

## Execution Waves

| Wave | Tasks (parallel) | Starts after | Notes |
|---|---|---|---|
| 0 | controller: T1 (scaffold, `wrangler`, `auth/wire.ts`, `auth/config.ts`; one `pnpm install`) | T0 values known; Plan 1 at ≥ `e406648` | lockfile owned here; runs in `../english-tool-plan2` |
| 1 | T2→T3 (one implementer), T4, T6, T7 | Wave 0 | T2, T3, T4, T6 append to `core/src/index.ts` · T7 dev port 5174 |
| 2 | T5, T8, T9, T10 | T5: Wave 0 · T8, T9: T6 + T7 merged · T10: T3 + T4 + T7 merged | T10's live verify step waits for T5 deployed · ports: T8 5175, T9 5176, T10 5173 |
| 3 | T11 | Plan 1 merged into `main` + Plan 2 rebased + T3, T4, T5, T6 merged | the only task touching `apps/extension` |
| 4 | T12 | all merged | |

**Shared files:** `packages/core/src/index.ts`: append-only (T1, T2, T3, T4, T6). `apps/web/src/pages/*` and `src/background.ts`: stubbed by T7 (wave 1), each then filled by exactly one of T8 / T9 / T10 (wave 2) — disjoint files. `apps/web/src/ui/Layout.tsx`: T7 creates, T10 touches only the status slot (different waves). `packages/core/src/cards/service.ts`: T6 only. `cards/repository.ts`: T2 only. `packages/core/package.json`, `pnpm-lock.yaml`, `eslint.config.js`, `.gitignore`: wave 0 only. `wxt.config.ts` and all `apps/extension/**`: T11 only, after Plan 1.
**Hidden edges:** T3 fused with T2 (consumes `mergeSnapshots`, `readLocal`, `applyLocal`, `SyncMeta`). T10 verify needs T5 deployed and T0's OAuth client. T9 calls `enrichAllPending` from T6. T11 needs Plan 1 Tasks 8–11 (`enrich.ts`, options and popup pages, `messages.ts`) merged.
**Critical path:** 0 → T2→T3 → T10 → (Plan 1 merge + rebase) → T11 → T12: 5 serial steps instead of 12; Waves 0–2 run fully in parallel with Plan 1 Tasks 8–12.
