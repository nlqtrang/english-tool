# Plan 4 — Distribution Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task, in the waves given in `## Execution Waves`. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the web app on GitHub Pages and the extension on GitHub Releases with CI, a one-command release, an in-extension update notice, a `too-new` data-loss guard, a privacy page, CSP, production-only Worker allowlists and an English README.

**Architecture:** Core contracts land first (the `too-new` error kind, supported-version constants, release-version helpers, public URLs, shared strings), because they change a union every app switches on. Then four independent streams run in parallel: Worker production config + local dev, CI/deploy workflows, the release script + release workflow, and the extension's update check. Then the web app's CSP and the docs/privacy page. Last, the controller and the owner ship: PR, deploys, OAuth Production, `v1.0.0`, and an install/update dry-run.

**Tech stack:** existing only — TypeScript strict, Preact, Vite, WXT (`wxt zip`), Wrangler, Zod, Node built-ins for the release script, GitHub Actions (official `actions/*` and `pnpm/action-setup`, SHA-pinned). No new npm dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-plan-4-distribution-design.md` (read it with this plan; §-refs point there).

This plan is intentionally task-level (owner's request): files, interfaces, decisions and checks, not code.

## Global Constraints

- No automated tests (CLAUDE.md). Each task verifies with `pnpm -r typecheck`, `pnpm lint`, `pnpm -r build`, plus its own Verify step (Playwright via `pnpm look`, `curl`, throwaway scripts that are not committed).
- No new npm dependencies; do not touch any `package.json` except where a task says so (Task 4: root `scripts.release`, and the extension `version` only via the release script). Never edit `pnpm-lock.yaml`.
- `packages/core` stays free of DOM, `chrome.*` and Worker globals; `fetch` is injected.
- Validate external data with Zod (GitHub API response, Drive file, backup file, storage reads).
- CI follows `.claude/rules/ci.md` verbatim: third-party actions pinned to a full commit SHA with a version comment; top-level `permissions: contents: read`; `pages: write` + `id-token: write` only on the Pages deploy job; `contents: write` only on the release job; no `pull_request_target`; `${{ github.event.* }}` only through `env:`; secrets only on the steps that use them.
- Extension rules (`.claude/rules/extension.md`): no new permissions (`alarms` exists; `<all_urls>` covers `api.github.com`); never open a URL taken from a response — the download link is always the fixed releases page URL; MV3 service worker keeps no module state.
- Worker rules: production CORS allowlist is only `chrome-extension://onpegbhkijholciembdfpkpokmmbhanf` and `https://nlqtrang.github.io`.
- Never log, print or put in a URL/error: the Gemini key, OAuth tokens, auth codes, the client secret, the Cloudflare token.
- User-visible strings go through the i18n catalogs (vi + en). README and privacy page: English only.
- Only the extension is versioned. First release: `v1.0.0`.
- The manifest `key` never changes.

## Review Focus

1. **No release yet / odd GitHub responses:** before `v1.0.0` exists `releases/latest` returns 404; also 403 rate-limit, offline, `tag_name` like `v1.0` or `release-1` → no banner, no badge, no console error spam, previous state kept. → Task 5 Verify.
2. **Extension at or ahead of the latest release** (the owner's dev build, or a friend right after updating) → no banner; after an update the badge clears on the next start without waiting a day. → Task 5 Verify.
3. **Drive/backup `version` edge cases:** `2` with otherwise invalid content → `too-new` (not `bad-file`); `"2"` (string), `0`, `1.5`, missing → `bad-file`; `1` → parses as today. Nothing is written locally or to Drive in either error case. → Task 1 Verify.
4. **Release script in a bad state:** dirty tree, not on `main`, behind `origin/main`, version not greater, tag already exists locally or on the remote, failing build → it stops before committing, tagging or pushing anything. → Task 4 Verify.
5. **CSP on rarely used paths of the deployed site:** dictionary audio playback, Gemini vs fallback lookup, sign-in redirect and token refresh, theme switch → no CSP violation in the console. → Task 6 Verify (local preview) and Task 8 (deployed site).

---

### Task 1: Core contracts and `too-new` wiring (Wave 0, controller)

**Files:**
- Modify: `packages/core/src/sync/types.ts`, `packages/core/src/sync/sync.ts`, `packages/core/src/schemas.ts`, `packages/core/src/backup.ts`, `packages/core/src/auth/config.ts`, `packages/core/src/index.ts` (append)
- Create: `packages/core/src/release.ts`
- Modify: `packages/ui/src/shared-strings.ts`
- Modify (only to keep exhaustive handling compiling): `apps/extension/src/entrypoints/options/AccountSection.tsx`, `apps/extension/src/background/sync.ts`, `apps/web/src/pages/settings/Account.tsx`, `apps/web/src/sync/runner.ts`

**Produces:**
- `SUPPORTED_SYNC_VERSION = 1` (sync types) and `SUPPORTED_BACKUP_VERSION = 1` (schemas). The Zod schemas keep `z.literal(1)` for now; the constants are what the pre-check compares against.
- `SyncErrorKind` and `SyncErrorKindSchema` gain `"too-new"`.
- In the Drive read path (`sync.ts`, where `BadFileError` is thrown today): before the full parse, read `version` with a loose schema (`{ version: integer }`, passthrough); if it is an integer greater than `SUPPORTED_SYNC_VERSION` throw a new `TooNewFileError`, mapped to `"too-new"`; otherwise continue as today (invalid → `bad-file`). Like `bad-file`, nothing is written.
- `class BackupTooNewError extends Error` exported from core; `importBackup` throws it when the file's `version` is an integer greater than `SUPPORTED_BACKUP_VERSION`, before any write.
- `release.ts`: `parseReleaseTag(tag: string): string | null` (accepts only `v` + three non-negative integers, returns `"X.Y.Z"`); `compareVersions(a: string, b: string): -1 | 0 | 1` (numeric per part); `fetchLatestReleaseVersion(fetchFn: typeof fetch): Promise<string | null>` (GETs `RELEASES_LATEST_API_URL` with `Accept: application/vnd.github+json`, a timeout, Zod `{ tag_name: string }`; returns `null` on any failure, never throws).
- `auth/config.ts` (public values, next to `WEB_APP_URL`): `RELEASES_LATEST_API_URL = "https://api.github.com/repos/nlqtrang/english-tool/releases/latest"`, `RELEASES_PAGE_URL = "https://github.com/nlqtrang/english-tool/releases/latest"`, `PRIVACY_URL = "https://nlqtrang.github.io/english-tool/privacy.html"`.
- Shared strings (vi / en):
  - `sync.tooNewExtension`: "Dữ liệu trên Drive được lưu bởi phiên bản mới hơn. Hãy cập nhật extension để tiếp tục đồng bộ." / "Your Drive data was saved by a newer version. Update the extension to keep syncing."
  - `sync.tooNewWeb`: "Dữ liệu trên Drive được lưu bởi phiên bản mới hơn. Hãy tải lại trang." / "Your Drive data was saved by a newer version. Reload the page."
  - `backup.tooNewExtension`: "File sao lưu được tạo bởi phiên bản mới hơn. Hãy cập nhật extension rồi thử lại." / "This backup was made by a newer version. Update the extension and try again."
  - `backup.tooNewWeb`: "File sao lưu được tạo bởi phiên bản mới hơn. Hãy tải lại trang rồi thử lại." / "This backup was made by a newer version. Reload the page and try again."
  - `common.download`: "Tải về" / "Download"; `common.privacy`: "Quyền riêng tư" / "Privacy".

- [ ] Implement the above. Apps: the extension Account section maps `too-new` → `sync.tooNewExtension`; the web Account page maps it → `sync.tooNewWeb`; the extension background sync and the web runner treat `too-new` exactly like `bad-file` (no retry loop, status shown). No other app behaviour changes in this task.
- [ ] **Verify:** typecheck/lint/build pass. Throwaway script (not committed) with an in-memory fake Drive client: remote file `{ version: 2, garbage: true }` → `too-new`; `{ version: "2" }`, `{ version: 0 }`, `{ version: 1.5 }`, `{}` → `bad-file`; a valid version-1 file → syncs as before; in both error cases the fake file and local cards are unchanged (Review Focus 3). Same script: `importBackup` with a version-2 backup → `BackupTooNewError`, repository untouched. `parseReleaseTag`: `v1.0.0` → `1.0.0`; `v1.0`, `1.0.0`, `release-1`, `v1.0.0-beta` → `null`. `compareVersions("1.10.0","1.9.0")` → `1`.
- [ ] Commit.

### Task 2: Worker production config and local development

**Files:** Modify `apps/auth-worker/wrangler.jsonc`, `apps/web/src/background.ts`; Create `apps/auth-worker/.dev.vars.example`.

**Consumes:** nothing from Task 1. **Produces:** production allowlists without `localhost`; a documented local-dev setup Task 7's README describes.

- [ ] `wrangler.jsonc`: `ALLOWED_ORIGINS` = extension origin + `https://nlqtrang.github.io`; `ALLOWED_REDIRECT_URIS` = the `chromiumapp.org` URI + `https://nlqtrang.github.io/english-tool/`. Turn off persistent Workers Logs and traces (`observability` disabled) with a comment: debug with `wrangler tail`; the privacy page relies on this (§5.7). Existing redacted `console.error` calls stay.
- [ ] `.dev.vars.example` (committed, no secret): `GOOGLE_CLIENT_SECRET=` placeholder plus `ALLOWED_ORIGINS` / `ALLOWED_REDIRECT_URIS` overrides that add `http://localhost:5173` and `http://localhost:5173/english-tool/`, with a header comment "copy to .dev.vars". Confirm `.gitignore` ignores `.dev.vars` but not the example.
- [ ] `apps/web/src/background.ts`: `workerUrl` is `http://localhost:8787` when `import.meta.env.DEV`, else `AUTH_WORKER_URL`. The extension is unchanged (always production).
- [ ] **Verify:** typecheck/lint/build pass; `pnpm --filter @english-tool/auth-worker build` (dry-run) output contains no `localhost`. With the owner's `.dev.vars` (Owner step O1): `wrangler dev` + `pnpm --filter @english-tool/web dev` → sign-in and one sync work locally; `curl` to the local Worker with `Origin: http://localhost:5173` gets CORS headers. The production 403 check for `localhost` happens in Task 8 after deploy.
- [ ] Commit.

### Task 3: CI and deploy workflows

**Files:** Create `.github/workflows/ci.yml`, `.github/workflows/deploy-web.yml`, `.github/workflows/deploy-worker.yml`.

**Consumes:** nothing. **Produces:** `ci.yml` is callable (`workflow_call`) so both deploy workflows run it first. No composite action: each workflow inlines its setup steps, so Task 4 can write its own workflow in parallel.

- [ ] Setup steps everywhere: checkout, `pnpm/action-setup` (version from `packageManager`), `actions/setup-node` with `node-version-file: .nvmrc` and pnpm cache, `pnpm install --frozen-lockfile`.
- [ ] `ci.yml`: on `pull_request`, `push` to `main`, and `workflow_call`; runs `pnpm -r typecheck`, `pnpm lint`, `pnpm -r build`.
- [ ] `deploy-web.yml`: on `push` to `main` and `workflow_dispatch`; job `check` calls `ci.yml`; job `build` builds `@english-tool/web` and uploads `apps/web/dist` with the official Pages artifact action; job `deploy` (needs build; environment `github-pages`; the only job with `pages: write` + `id-token: write`) deploys it. Concurrency group `pages`, no cancel-in-progress.
- [ ] `deploy-worker.yml`: on `push` to `main` with paths `apps/auth-worker/**`, `packages/core/**`, `pnpm-lock.yaml`, and `workflow_dispatch`; job `check` calls `ci.yml`; job `deploy` runs `pnpm --filter @english-tool/auth-worker run deploy` with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from secrets set in that step's `env` only. Concurrency group `worker`.
- [ ] Every `uses:` pinned to a full SHA with a `# vX.Y.Z` comment (look up current SHAs from each action's releases).
- [ ] **Verify:** `git grep -n "uses:" .github` shows only 40-hex SHAs; no `github.event` inside any `run:`; top-level permissions are `contents: read` in all three files. Real runs happen in Task 8 (CI on the PR, deploys after merge).
- [ ] Commit.

### Task 4: Release script and release workflow

**Files:** Create `tools/release.ts`, `.github/workflows/release.yml`; Modify root `package.json` (add `"release": "node --experimental-strip-types tools/release.ts"`), `apps/extension/wxt.config.ts` (zip artifact name only).

**Consumes:** nothing. **Produces:** `pnpm release X.Y.Z [--dry-run]`; a release zip named `english-tool-X.Y.Z-chrome.zip`.

- [ ] `wxt.config.ts`: set the zip artifact template to `english-tool-{{version}}-chrome.zip`; touch nothing else in the file.
- [ ] `tools/release.ts` (Node built-ins only; call `git`/`pnpm` via `child_process`, working on Windows where `pnpm` is `pnpm.cmd`). Refuses, with a one-line reason and non-zero exit, unless: the argument is `X.Y.Z` and greater than `apps/extension/package.json` `version` (same numeric per-part rule as core `compareVersions`, re-implemented in the script: core's extensionless imports and dependencies do not load under `--experimental-strip-types`); branch is `main`; `git status --porcelain` is empty; after `git fetch`, `main` equals `origin/main`; tag `vX.Y.Z` exists neither locally nor on `origin`. Then runs `pnpm -r typecheck`, `pnpm lint`, `pnpm -r build`; on success writes the new `version` into `apps/extension/package.json` only (keep formatting), commits `release: vX.Y.Z` (that file only), creates annotated tag `vX.Y.Z`, runs `git push --atomic origin main vX.Y.Z`, and prints the Actions and Releases URLs. `--dry-run` does every check and the build, prints what it would do, and changes nothing.
- [ ] `release.yml`: on `push` tags `v*.*.*`. One job with `contents: write`. Steps: checkout with full history; fail unless `GITHUB_REF_NAME` (via `env`) equals `v` + extension `package.json` version; fail unless the tagged commit is an ancestor of `origin/main`; setup + install; `pnpm --filter @english-tool/extension zip`; fail if `unzip -l` of the zip lists any `.env` or `.map` entry; `gh release create "$TAG" <zip> --verify-tag --generate-notes` with `GH_TOKEN` in that step's env only.
- [ ] **Verify:** typecheck/lint pass. On a scratch branch or with local state arranged by hand (then restored): dirty tree → refuses; not on `main` → refuses; version `0.1.0` or lower → refuses; existing local tag → refuses; a deliberately broken build (throwaway edit) → refuses after the build step with nothing committed (`git log` and `git tag` unchanged) — Review Focus 4. `pnpm release 1.0.0 --dry-run` on a clean, up-to-date `main` prints the plan and changes nothing. `pnpm --filter @english-tool/extension zip` locally → zip named as above with no `.env`/`.map` entries.
- [ ] Commit.

### Task 5: Extension update check, `too-new` and backup UI, privacy link

**Files:** Create `apps/extension/src/background/update.ts`, `apps/extension/src/ui/UpdateBanner.tsx`; Modify `apps/extension/src/entrypoints/background.ts`, `apps/extension/src/messages.ts`, `apps/extension/src/background/router.ts`, `apps/extension/src/entrypoints/popup/App.tsx`, `apps/extension/src/entrypoints/popup/strings.ts`, `apps/extension/src/entrypoints/options/App.tsx`, `apps/extension/src/entrypoints/options/AccountSection.tsx`, `apps/extension/src/entrypoints/options/BackupSection.tsx`, `apps/extension/src/entrypoints/options/strings.ts`, `apps/extension/src/ui/strings.ts`.

**Consumes:** Task 1 (`fetchLatestReleaseVersion`, `compareVersions`, `RELEASES_PAGE_URL`, `PRIVACY_URL`, `BackupTooNewError`, shared strings). **Produces:** runtime message `{ type: "update-status" }` → `{ latestVersion: string | null; available: boolean }`.

- [ ] `update.ts`: `UPDATE_ALARM = "update-check"`, period 1440 minutes; storage key `updateCheck` holding `{ latestVersion: string | null; checkedAt: number }` (Zod-validated on read; invalid → treated as never checked). `checkForUpdate(): Promise<void>` calls core `fetchLatestReleaseVersion`; on `null` it changes nothing (keeps the previous state, logs nothing); on a version it stores it and calls `refreshBadge()`. `refreshBadge(): Promise<void>` sets a small badge when the stored version is greater than `browser.runtime.getManifest().version`, and clears it otherwise. `getUpdateStatus()` backs the message.
- [ ] `background.ts`: create the alarm if missing (same pattern as the enrich alarm); on alarm → `checkForUpdate`; on `runtime.onStartup` and `runtime.onInstalled` → `refreshBadge()` immediately, then `checkForUpdate()` if `checkedAt` is older than 24 h (Review Focus 2: the badge clears right after an update).
- [ ] Messages/router: add `update-status` (no payload; existing `sender.id` check applies). `ErrorResponse.error` gains `"file-too-new"`; the `import` handler returns it when `importBackup` throws `BackupTooNewError`. `BackupSection` shows `backup.tooNewExtension` for it.
- [ ] `UpdateBanner` (used by popup and Options): hidden unless `available`; text "Đã có phiên bản mới v{version}" / "New version v{version} available", a `common.download` link to `RELEASES_PAGE_URL` (opens a new tab), and the hint "Giải nén đè lên thư mục cũ rồi bấm Reload. Đừng gỡ extension." / "Extract it over your current folder, then click Reload. Don't remove the extension." Strings live in `apps/extension/src/ui/strings.ts`.
- [ ] `AccountSection`: when the sync error is `too-new`, add a `common.download` link to `RELEASES_PAGE_URL` next to the message. Options page: a `common.privacy` link to `PRIVACY_URL` (footer or Account section).
- [ ] **Verify:** typecheck/lint/build pass. Load the built extension with `pnpm look`: (a) real GitHub today (no release → 404) → no banner, no badge, no uncaught error in the service worker console (Review Focus 1); (b) throwaway, uncommitted stub of `fetchLatestReleaseVersion` returning `"9.9.9"` → badge + banner in popup and Options, link goes to the releases page; (c) stub returning the manifest's own version, and a lower one → nothing shown; (d) stub at `"9.9.9"`, then rebuild with the stub returning the current version and reload → badge gone at startup (Review Focus 2); (e) import a version-2 backup in Options → `backup.tooNewExtension`; (f) the built `manifest.json` has no `content_security_policy` key (MV3 default kept, §5.8) and the PDF viewer still opens a PDF. Screenshots of popup and Options with the banner, vi and en, light and dark.
- [ ] Commit.

### Task 6: Web CSP, backup `too-new`, privacy link

**Files:** Modify `apps/web/vite.config.ts`, `apps/web/src/pages/Settings.tsx`, `apps/web/src/pages/settings/Account.tsx`, the web settings strings file if a new key is needed.

**Consumes:** Task 1 (`BackupTooNewError`, `PRIVACY_URL`, shared strings); Task 2's `background.ts` change is in a different file (no overlap).

- [ ] `vite.config.ts`: a small inline plugin applied to **build only** that injects `<meta http-equiv="Content-Security-Policy">` as the first element of `<head>`. Start from §5.8: `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; img-src 'self' data:; connect-src 'self' https://www.googleapis.com https://generativelanguage.googleapis.com https://translate.googleapis.com https://api.dictionaryapi.dev https://english-tool-auth.quynhtrang.workers.dev` + any Google OAuth endpoint the web app calls directly (check `signin.ts` and core auth: revoke) + `media-src` for wherever dictionary audio is hosted. Add `style-src` only if the preview shows violations. The list lives in one constant with a comment per origin.
- [ ] `Settings.tsx`: the backup import shows `backup.tooNewWeb` when `importBackup` throws `BackupTooNewError` (other errors keep today's message).
- [ ] `Account.tsx`: a `common.privacy` link to `PRIVACY_URL`.
- [ ] **Verify:** typecheck/lint/build pass; built `dist/index.html` has the meta tag, `pnpm --filter @english-tool/web dev` does not. `vite preview` + Playwright with console capture: navigate every page, Add-page lookup with a Gemini key and without (fallback), play pronunciation audio, switch theme and language → zero CSP violations (Review Focus 5, local half; sign-in and sync are checked on the deployed site in Task 8 because the production Worker rejects preview origins). Import a version-2 backup → `backup.tooNewWeb`.
- [ ] Commit.

### Task 7: README, privacy page, doc updates

**Files:** Modify `README.md`, `CLAUDE.md`, `docs/superpowers/specs/2027-01-01-english-tool-design.md`; Create `apps/web/public/privacy.html`, `apps/web/public/privacy.css`, `docs/images/*.png`.

**Consumes:** Tasks 2, 4, 5 merged (README describes their actual commands and UI; the privacy page describes logs-off and the update check).

- [ ] `privacy.html` + `privacy.css`: static, no scripts, readable at 360 px, light/dark via `prefers-color-scheme`; its own restrictive meta CSP (`default-src 'none'; style-src 'self'`). Content exactly per §5.6. Data deletion: remove the app's hidden data in Google Drive (Settings → Manage apps → English Tool → Delete hidden app data), revoke access at Google Account → Security → Third-party connections, and clear local data by removing the extension / clearing site data — check each click path against Google's current UI and adjust wording.
- [ ] `README.md` sections per §5.9, in English. Screenshots captured with `pnpm look` into `docs/images/` (popup, lookup popup on a page, web review at phone width, Options Gemini section). The two `chrome://extensions` steps reference `docs/images/install-developer-mode.png` and `docs/images/install-load-unpacked.png`, which the owner provides (O4). Development section: `pnpm install`, dev commands, copy `.dev.vars.example` → `.dev.vars`, `wrangler dev`. Releasing section: `pnpm release X.Y.Z` (and `--dry-run`).
- [ ] Main spec: §6 lists the four plans as they happened; §3 says Production is required (Testing refresh tokens expire after 7 days).
- [ ] `CLAUDE.md`: under Code, the data-version rule from §5.4 verbatim in spirit ("from v1.0.0 on, any change to the shape of synced or backed-up data must bump the sync/backup file version and keep reading older versions"); one line "Release the extension with `pnpm release X.Y.Z`".
- [ ] **Verify:** `pnpm -r build` → `apps/web/dist/privacy.html` exists; open it with `pnpm look` at 360 px and desktop, light and dark. Every README link and image path resolves (except O4's two images, listed in the Task 8 checklist). Read the privacy page against the code: nothing it says is contradicted by Task 2's `wrangler.jsonc` or Task 5's update check.
- [ ] Commit.

### Task 8: Ship (controller + owner)

**Consumes:** all tasks merged on `plan-4-distribution`; owner steps O1–O4 done.

- [ ] Whole-branch review; `pnpm -r typecheck && pnpm lint && pnpm -r build` green.
- [ ] Ask the owner, then push the branch and open the PR to `main`; `ci.yml` must pass on it. The owner merges.
- [ ] After merge: `deploy-web` and `deploy-worker` succeed; `https://nlqtrang.github.io/english-tool/` and `/privacy.html` return 200; `curl` to the production Worker with `Origin: http://localhost:5173` → 403, with the Pages origin → allowed.
- [ ] On the deployed site, desktop and phone: sign in, sync, lookup (Gemini and fallback), audio, theme switch — no CSP violations in the console (Review Focus 5).
- [ ] Owner: O5 (OAuth Production), and O6 only if Google asks. Then confirm sign-in still works on the web app and the extension.
- [ ] Owner runs `pnpm release 1.0.0` (after `--dry-run`); `release.yml` passes; the Release has `english-tool-1.0.0-chrome.zip` with generated notes; download it and check it loads.
- [ ] Owner: O7 dry-run. Report anything that differs from the README and fix it in a follow-up PR.

## Owner steps

| Step | What | Needed before |
|---|---|---|
| O1 | Create `apps/auth-worker/.dev.vars` from `.dev.vars.example` with the client secret; if the secret is lost, add a new secret to the OAuth client in Google Cloud Console and `wrangler secret put GOOGLE_CLIENT_SECRET` with it | Task 2 Verify |
| O2 | GitHub → repo Settings → Pages → Build and deployment → Source: **GitHub Actions** | PR merge (Task 8) |
| O3 | Cloudflare → API token with *Workers Scripts: Edit* on the account; GitHub → Settings → Secrets and variables → Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | PR merge |
| O4 | Screenshots of `chrome://extensions` with Developer mode on, and of the Load unpacked dialog, saved as `docs/images/install-developer-mode.png`, `docs/images/install-load-unpacked.png`, committed to the branch | PR merge |
| O5 | Google Cloud Console → OAuth consent screen: home page `https://nlqtrang.github.io/english-tool/`, privacy policy `…/privacy.html`, authorized domain `nlqtrang.github.io`, no logo → **Publish app**. Keep the `localhost` redirect URI on the OAuth client. If Production shows users any warning, tell Claude before friends install | Privacy page live |
| O6 | **Only if Google asks to verify the domain:** create public repo `nlqtrang.github.io` containing only Google's verification file, enable Pages on it, verify URL-prefix property `https://nlqtrang.github.io/` in Search Console with the account that owns the Cloud project | O5 |
| O7 | Fresh Chrome profile: build a local zip at version `0.9.0` (uncommitted edit), install it per README, sign in, save 3 cards, confirm the banner offers v1.0.0, extract the v1.0.0 zip over the same folder, click Reload → cards still there, signed in, banner and badge gone. Then follow the README once more from scratch with only the Releases zip | `v1.0.0` released |

## Execution Waves

| Wave | Tasks (parallel) | Starts after | Notes |
|---|---|---|---|
| 0 | T1 (controller) | — | no dependency installs in this plan |
| 1 | T2, T3, T4, T5 | T1 merged | T2 Verify needs O1 |
| 2 | T6, T7 | T6: T1 merged (may start in wave 1 if a slot frees) · T7: T2 + T4 + T5 merged | |
| 3 | T8 (controller + owner) | all merged, O1–O4 done | |

**Shared files:** `apps/web/src/background.ts` (T2) and `apps/web/vite.config.ts` / `Settings.tsx` / `Account.tsx` (T6) are different files. `apps/extension/wxt.config.ts`: structural, T4 only. `.github/workflows/*`: one file per workflow, T3 owns three, T4 owns `release.yml`; no shared composite action. `packages/ui/src/shared-strings.ts`, `AccountSection.tsx`: T1 (wave 0) then T5 (wave 1) — sequential. Root `package.json`: T4 only. `pnpm-lock.yaml`: untouched.
**Hidden edges:** T7's README documents T2's `.dev.vars.example`, T4's `pnpm release` and T5's banner; its privacy page depends on T2's logs-off and T5's GitHub check. T8's CSP check on the deployed site completes T6's Verify.
**Critical path:** T1 → T5 → T7 → T8 (4 serial steps instead of 8).
