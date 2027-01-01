# Plan 4 — Distribution — Design

Date: 2027-01-01 · Builds on: main spec `2027-01-01-english-tool-design.md` (§3, §5.8) and Plan 3 (`2027-01-01-plan-3-features-and-refactor-design.md`, which moved distribution here as Plan 4).

## 1. Intent

Make the tool usable by **a few acquaintances** without the owner's help: the web app is live on GitHub Pages, the extension is a zip on GitHub Releases with a README they can follow alone, and Google sign-in keeps working past 7 days. The overriding concern is the main spec's anti-goal **data loss**: once friends install, their extensions stay on the version they installed (zip installs never auto-update) while the web app always runs the newest build. Plan 4 must make that gap visible and safe.

## 2. Goals / non-goals / anti-goals

**Goals**
- Pushing to `main` deploys the web app (and the auth Worker when it changed). Today nothing deploys; Pages returns 404; the Worker was deployed by hand in Plan 2.
- One command (`pnpm release X.Y.Z`) publishes an extension release; CI builds the zip and attaches it to a GitHub Release.
- The extension tells its user when a newer release exists.
- An old extension that meets Drive data written by a newer app stops syncing with a clear "update the extension" message instead of silently dropping fields.
- English README with install, **safe update**, Gemini key and privacy sections; a privacy page on Pages.
- Production hardening: CSP on the web app, no `localhost` in the production Worker allowlists, Worker stops keeping request logs, OAuth consent screen moved to Production.

**Non-goals**
- Chrome Web Store / Edge Add-ons publishing (main spec: no store).
- Firefox.
- Auto-update of the extension (impossible for unpacked zips).
- Version numbers for the web app or the Worker (only the extension is versioned).
- Vietnamese README or privacy page (owner's decision: English only, per CLAUDE.md).

**Anti-goals** (failure even if it works)
- A friend loses cards while updating the extension.
- An old extension silently strips fields a newer app added.
- The update check nags, blocks, or shows errors when GitHub is unreachable.
- CI gains write access to `main` or sees the Google client secret.
- The privacy page says something the code doesn't do.

## 3. Constraints

- Everything free: GitHub Actions + Pages, Cloudflare Workers free tier.
- CI follows `.claude/rules/ci.md`: third-party actions pinned to a full commit SHA with a version comment; top-level `permissions: contents: read`, elevated per job only (`pages: write` + `id-token: write` for Pages, `contents: write` only in the release job); no `pull_request_target`; `${{ github.event.* }}` only via `env:`; secrets only in the steps that use them; release zip built with `wxt zip` from a tag and checked for `.env` files and source maps.
- Extension rules (`.claude/rules/extension.md`): no new permissions without asking (none are needed: `alarms` exists, `<all_urls>` covers `api.github.com`); never open a URL taken from external data; MV3 service worker keeps no module state (use `chrome.alarms` + storage).
- Worker rules (`.claude/rules/auth-worker.md`): CORS allowlist is only the pinned `chrome-extension://onpegbhkijholciembdfpkpokmmbhanf` origin and `https://nlqtrang.github.io`.
- CLAUDE.md: no automated tests (verify with typecheck / lint / build / running the app); no new dependencies without asking; `packages/core` stays environment-agnostic; validate external data (GitHub API response included) with Zod; never log secrets.
- The manifest `key` (fixed extension ID) must not change — the safe-update procedure depends on it.
- Node from `.nvmrc` (22.24.0); pnpm from `packageManager` (`pnpm@12.30.1`).

## 4. Approaches considered

**How friends learn about a new extension version**

| Approach | Trade-off | Outcome |
|---|---|---|
| A. Owner messages them | No code; a missed message leaves a friend with failing sync and no explanation | Rejected |
| **B. Extension checks GitHub Releases daily and shows "update available"** | Small amount of code, no new permission; fixes the silent-gap problem | **Chosen by owner** |
| C. B + the web app warns when it detects an older extension | Needs extension↔web detection; little extra value over B + the `too-new` sync error | Rejected |

**Release flow**

| Approach | Trade-off | Outcome |
|---|---|---|
| A. Manual: edit version, commit, tag, push | Nothing to write; three steps to remember each time | Rejected |
| **B. Local script `pnpm release X.Y.Z`** (plain Node, no dependency) | One command, tag and version cannot diverge; ~50 lines to write | **Chosen by owner** |
| C. `workflow_dispatch` button that bumps, commits to `main`, tags | Releasable from a phone; CI needs write access to `main`, clashes with least-privilege and future branch protection | Rejected |
| release-please | Derives versions from conventional commits, but PRs are squash-merged with non-conventional titles (`Plan 3 features and refactor (#3)`) | Dropped early |

**README language:** English only (owner chose this over an English README + separate Vietnamese install guide, and over a bilingual file).

**`localhost`:** production Worker drops it; local development runs the Worker locally (below). Chosen over keeping `localhost` in production (violates the Worker rule) and over a second dev Worker/OAuth client (a second client in the same Google project still shares `appDataFolder`, so it buys nothing).

## 5. Decisions

### 5.1 CI and deploys
- **On pull request and push to `main`:** install, `pnpm -r typecheck`, `pnpm lint`, `pnpm -r build`.
- **On push to `main`:** build `apps/web` and deploy it to GitHub Pages with the official Pages actions (upload artifact → deploy). Also runnable by `workflow_dispatch`.
- **On push to `main` touching `apps/auth-worker/**`, `packages/core/**` or `pnpm-lock.yaml`:** `wrangler deploy` for `apps/auth-worker`, using repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, exposed to that step only. `GOOGLE_CLIENT_SECRET` stays a Cloudflare secret; CI never reads or sets it.
- Deploys run only after the typecheck/lint/build checks pass for that commit.
- *Builder's call:* how jobs are split across workflow files; whether web deploy also uses a path filter.

### 5.2 Extension release
- **Script `tools/release.ts`, run as `pnpm release X.Y.Z`** (root `package.json` script, same style as `look`: `node --experimental-strip-types`). It refuses unless: the argument is a valid semver greater than the current extension version; the current branch is `main`; the working tree is clean; local `main` equals `origin/main` after `git fetch`. Then it runs `pnpm -r typecheck`, `pnpm lint`, `pnpm -r build` (fail fast), sets `version` in `apps/extension/package.json`, commits `release: vX.Y.Z`, creates an annotated tag `vX.Y.Z`, and pushes commit and tag together (`git push --atomic origin main vX.Y.Z`). It prints what it will do and where to watch the release. `main` has no branch protection today (owner confirmed), so the direct push works; if protection is ever enabled, the owner must keep an admin bypass or this script has to move to a release-PR flow.
- **Release workflow on tag `v*.*.*`:** fails unless the tag equals `v` + `apps/extension/package.json` version and the tagged commit is on `main`. Builds with `wxt zip`, fails if the zip contains any `.env*` or `*.map` file, then creates a GitHub Release for the tag with GitHub-generated notes and the zip attached. Only this job has `contents: write`.
- **First release to friends: `v1.0.0`** (current version is `0.1.0`).
- Only the extension package's version is bumped; web, Worker, core and ui versions stay as they are.

### 5.3 Update check in the extension
- The background service worker checks `https://api.github.com/repos/nlqtrang/english-tool/releases/latest` (unauthenticated; drafts and pre-releases are excluded by that endpoint) once a day via a `chrome.alarms` alarm, and once on service-worker startup if the last check is older than a day.
- The response is validated with Zod (only `tag_name` is needed). `tag_name` must parse as `vX.Y.Z`; anything else is ignored. It is compared with `browser.runtime.getManifest().version` by semver.
- The result (`latestVersion`, `checkedAt`) is stored in `storage.local`. A failed check (offline, rate limit, bad response) keeps the previous result and shows nothing.
- When a newer version exists: the toolbar icon gets a small badge, and the popup and Options page show a one-line banner "New version vX.Y.Z available — Download" plus a short hint "Extract it over your current folder, then click Reload. Don't remove the extension." The Download link is the **fixed** URL `https://github.com/nlqtrang/english-tool/releases/latest`, never a URL from the API response.
- Strings go through the Plan 3 i18n system (vi/en), like all other extension strings.
- The check never calls Gemini, Drive or the Worker, and never blocks any other feature.
- *Builder's call:* whether the semver compare and the response schema live in `packages/core` (with injected `fetch`) or in the extension; badge text/colour.

### 5.4 `too-new` sync error (data-loss guard)
- Today any Drive file that fails `SyncFileSchema` (`version: z.literal(1)`) raises `BadFileError` → `bad-file` → "the file on Drive could not be read". That message is wrong for a file written by a newer app, and it is the same for a truly corrupt file.
- Add a supported-version constant in core (currently `1`). Before full parsing, read the file's `version` loosely: if it is an integer **greater** than the supported version → new error kind **`too-new`**; otherwise parse as today (invalid → `bad-file`). Like `bad-file`, `too-new` writes nothing locally or to Drive.
- `SyncErrorKind` and `SyncErrorKindSchema` gain `too-new`. New shared strings (vi/en):
  - Extension (Options → Account, and the popup if it shows sync state): "Your Drive data was saved by a newer version. Update the extension to keep syncing." + the fixed Download link.
  - Web app (Settings → Account): "Your Drive data was saved by a newer version. Reload the page." (the web app is always current; only a stale open tab can hit this).
- The backup `.json` import applies the same rule: a backup with a higher `version` is refused with a "made by a newer version" message rather than a generic parse error.
- **New project rule (add to CLAUDE.md):** from v1.0.0 on, any change to the shape of synced or backed-up data (cards, sets, settings, review logs) must bump the sync/backup file version and keep reading older versions. Rationale: Zod strips unknown keys, so an old extension would otherwise drop new fields on its next push.

### 5.5 `localhost` and local development
- Production `wrangler.jsonc` `ALLOWED_ORIGINS` / `ALLOWED_REDIRECT_URIS` contain only the extension and `https://nlqtrang.github.io` entries.
- Local dev: `apps/auth-worker/.dev.vars` (gitignored) sets `GOOGLE_CLIENT_SECRET` and overrides both allowlists to add `http://localhost:5173` / `http://localhost:5173/english-tool/`; the owner runs `wrangler dev`.
- The web app picks the Worker URL at build time: dev builds (`import.meta.env.DEV`) use the local Worker (`http://localhost:8787`), production builds use `AUTH_WORKER_URL`. `createAuthClient` already takes `workerUrl`, so core does not change. The extension always uses the production Worker (its origin is allowed there).
- The Google OAuth client keeps its `localhost` redirect URI (Google allows it; dev sign-in needs it). This is an owner setting in Google Cloud Console, not a repo change.

### 5.6 Privacy page
- A static `privacy.html` served by the web app on Pages (`https://nlqtrang.github.io/english-tool/privacy.html`), same domain as the app home page (Google requires this for the consent screen). English only.
- It states, and the code must match: cards, settings and the Gemini key live only in the user's browser and in their own Google Drive `appDataFolder` (scope `drive.appdata`; the app cannot see other Drive files); looked-up text is sent to Google Gemini (with the user's own key) or, as fallback, to Google Translate and dictionaryapi.dev; **Gemini's free tier may use submitted content to improve Google's models**; the auth Worker on Cloudflare only exchanges and refreshes sign-in tokens and stores nothing; the update check contacts GitHub; no analytics, no ads, no owner server holding user data; how to delete data (sign out, remove the app's access in Google Account settings, which deletes `appDataFolder` data… *builder verifies the exact wording of what Google does*).
- Linked from: README, web app Settings/Account, extension Options, OAuth consent screen.

### 5.7 Worker logs
- The Worker currently has Workers Logs on with `head_sampling_rate: 1` (every request's metadata kept on Cloudflare). *Claude's call:* turn persistent Workers Logs and traces off in `wrangler.jsonc`; debugging uses `wrangler tail` (live only). The existing redacted `console.error` calls stay. Reason: the privacy page can then truthfully say the Worker keeps nothing. (The owner was told "keep only redacted error logs"; Workers Logs cannot filter by level, so off is the closest honest setting.)

### 5.8 CSP
- **Web app:** GitHub Pages cannot set response headers, so the production build injects a `<meta http-equiv="Content-Security-Policy">` as early as possible in `<head>`. Not applied in the Vite dev server (it needs inline scripts for HMR). Baseline: `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; img-src 'self' data:`; `connect-src 'self'` plus exactly the origins the web app calls: Drive (`https://www.googleapis.com`), Gemini (`https://generativelanguage.googleapis.com`), `https://translate.googleapis.com`, `https://api.dictionaryapi.dev`, the Worker, and any Google OAuth endpoint the web app calls directly; `media-src` for dictionary pronunciation audio. *Builder verifies* the exact origin list (including where dictionary audio files are hosted) and whether `style-src` needs anything beyond `'self'`, by running the built app: sign-in, sync, lookup with and without Gemini, audio playback, theme switch — with no CSP violations in the console.
- **Extension:** keep the MV3 default CSP (it already allows `'wasm-unsafe-eval'` for PDF.js). Verify there is no `content_security_policy` override; nothing to add.

### 5.9 README (English)
Sections: what it is (one paragraph + screenshot); install on Chrome (download zip from Releases → extract to a folder you'll keep → `chrome://extensions` → Developer mode → Load unpacked) with screenshots; one line for Edge (`edge://extensions`, same steps); **updating safely** (download the new zip, extract over the same folder replacing files, click Reload; never Remove — removing deletes cards not yet synced to Drive); sign in with Google; getting a Gemini key (optional, link to the in-extension guide); the web app link, including on a phone; keyboard shortcuts and where to rebind them; privacy (short + link to `privacy.html`); development (`pnpm install`, dev commands, local Worker with `.dev.vars`); releasing (`pnpm release X.Y.Z`).
- Screenshots: captured with Playwright via `tools/look.ts` where possible and committed under `docs/images/`. *Builder's call* for screens Playwright can't capture well (e.g. `chrome://extensions`): the owner takes those by hand.

### 5.10 Docs to update
- Main spec §6: replace "split into 3 plans" with the actual four plans; §3: note Production is required (Testing refresh tokens expire after 7 days).
- CLAUDE.md: the data-version rule (5.4) and a one-line pointer to `pnpm release`.

## 6. Owner-side steps (outside the repo)

The plan should list these as owner tasks with exact click paths, and order code tasks so each is done before it's needed:
1. GitHub → Settings → Pages → Source: **GitHub Actions**.
2. Cloudflare: create an API token (Workers Scripts: Edit) → GitHub repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
3. Recreate `apps/auth-worker/.dev.vars` for local Worker dev (the old copy was lost with a removed worktree); if the client secret isn't available, add a new secret to the OAuth client in Google Cloud Console and update the Cloudflare secret too.
4. Google Cloud Console → OAuth consent screen (after the privacy page is live): app home page = web app URL, privacy policy = `privacy.html` URL, authorized domain `nlqtrang.github.io`; no logo (a logo triggers brand verification); **Publish app** to Production. Only the non-sensitive `drive.appdata` scope is requested, so full app verification is not required. *Builder verifies the current console flow and whether an unverified Production app shows any warning to users; if it does, the plan reports it to the owner before friends install.*
   - **Only if Google asks to verify `nlqtrang.github.io`** (owner agreed): verification needs a file at the domain root, which the web app (a project site under `/english-tool/`) cannot serve. The owner creates a public repo named `nlqtrang.github.io` containing only Google's verification file, enables Pages on it, and verifies a URL-prefix property `https://nlqtrang.github.io/` in Google Search Console with the same Google account that owns the Cloud project. Staying in Testing is not the fallback.
5. After the first release: install `v1.0.0` from the Releases zip on a clean browser profile following only the README, and do one update dry-run (install an older zip, then update by extracting over it) to confirm cards survive.

## 7. Verification (no automated tests)
- `pnpm -r typecheck`, `pnpm lint`, `pnpm -r build` locally and in CI.
- Web: the Pages URL loads, sign-in and sync work on desktop and phone, no CSP violations.
- Worker: requests from `http://localhost:5173` are rejected by the production Worker; allowed from Pages and the extension; local dev works through `wrangler dev`.
- Release: a throwaway tag on a fork or a `v0.x` pre-test is *builder's call*; the tag/version mismatch and zip-content checks are exercised once by hand.
- Update check: point it (temporarily, locally) at a version lower than a real release to see the banner and badge; offline shows nothing.
- `too-new`: with a local fake Drive file / backup of `version: 2` → extension shows the update message, web shows reload, nothing is written.

## 8. Left to the builder
- Workflow file layout, job names, caching.
- Where update-check logic lives (core vs extension) and badge styling.
- Exact CSP origin list (verified by running the app).
- Privacy page styling (plain, readable on a phone; may reuse `packages/ui` tokens).
- Screenshot capture method per screen.
- How the release script reports progress and errors.
