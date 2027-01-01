# CLAUDE.md

Design spec: `docs/superpowers/specs/2027-01-01-english-tool-design.md`.
Area-specific rules live in `.claude/rules/` and load when working on matching paths.

## Language
- All project files are written in **English**: docs, specs, plans, README, code comments, commit messages, PR descriptions.
- Talk to the user in **Vietnamese** (keep technical terms in English).

## Testing
- **Do not write automated tests** (owner's decision). This overrides any skill that requires tests first (e.g. TDD).
- Verify instead with `pnpm -r typecheck`, `pnpm -r lint`, `pnpm -r build`, and by running the app and looking at it.

## Code
- pnpm workspaces monorepo: `packages/core`, `apps/extension`, `apps/web`, `apps/auth-worker`.
- TypeScript strict. No `any`, no `as unknown as T`.
- Validate all external data at the boundary with a schema before use: Gemini / dictionary / translate responses, Drive files, OAuth responses, runtime messages.
- `packages/core` is environment-agnostic: no `chrome.*`, DOM, or Worker globals. Inject storage / fetch / clock.
- Every Gemini call must have a fallback path (free dictionary / translate) and must never block on a missing key.
- Sync merge (per card, tombstones) must be deterministic and idempotent.
- From v1.0.0 on, any change to the shape of synced or backed-up data (cards, sets, settings, review logs) must bump the sync/backup file version and keep reading older versions. Zod strips unknown keys, so an old extension would otherwise drop new fields on its next push. A data-version bump must ship together with an extension release (run `pnpm release X.Y.Z` right after merging it): the web app deploys on every merge to main while extensions only update via releases, so otherwise every extension is told to update while no update exists.
- Release the extension with `pnpm release X.Y.Z` (add `--dry-run` to check first).
- Do not add dependencies without asking the user first.

## Secrets
- Never log, print, or put in error messages, URLs, or committed files: the Gemini API key, OAuth access/refresh tokens, auth codes, client secret. Redact before logging errors.
- Send the Gemini key in the `x-goog-api-key` header, never as a `?key=` query param.
