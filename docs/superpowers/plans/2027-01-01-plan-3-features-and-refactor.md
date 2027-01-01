# Plan 3 — Features and Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task, in the waves given in `## Execution Waves`. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bilingual UI (vi/en), Light/Dark/System theme, a redesigned review web app, word family / dependent prepositions / single-verb equivalents from Gemini (with backfill of old cards), and the Plan 2 deferred refactors.

**Architecture:** Shared contracts land first (core types and settings, plus a new DOM-aware workspace package `packages/ui` for i18n, theme and design tokens). Then core logic, the web design system and multi-tab coordination run in parallel; then pages and extension surfaces in parallel; then the remaining pages and the backfill wiring.

**Tech stack:** existing only — TypeScript strict, Preact 11, Vite, WXT, Zod 4, ts-fsrs. `packages/ui` depends on `preact` (same version the apps already use) and `@english-tool/core`; no new npm dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-plan-3-features-and-refactor-design.md` (read it with this plan; section refs like §5.4 point there).

This plan is intentionally task-level (owner's request): files, interfaces, decisions and checks, not code.

## Global Constraints

- No automated tests (CLAUDE.md). Each task verifies with `pnpm -r typecheck`, `pnpm lint`, `pnpm -r build`, plus the checks listed in its Verify step (Playwright via `pnpm look`, throwaway scripts that are not committed).
- No new npm dependencies. Do not touch any `package.json` or `pnpm-lock.yaml` after Task 1.
- `packages/core` stays free of DOM, `chrome.*` and Worker globals.
- Validate external data with Zod at the boundary (Gemini responses, cache reads, Drive, runtime messages).
- Drive sync file and backup file stay `version: 1`; new fields are optional / defaulted so pre-Plan-3 data parses.
- No more Gemini requests per lookup; new lookup data comes from the same request (§4).
- Extension rules in `.claude/rules/extension.md` (no new permissions, no innerHTML, Shadow DOM only, content scripts never read storage directly). Web rules in `.claude/rules/web.md` (mobile-first, ≥ 44 px targets, visible focus, `prefers-reduced-motion`, every action has a shortcut).
- UI strings: every user-visible string goes through the i18n catalogs (§5.2). Strings are colocated with the feature that owns them (a `strings.ts` next to the page/component, `{ vi, en }`); only strings used by both apps go in `packages/ui` shared strings. Dates and numbers use `Intl` with the chosen language. Manifest name/description and `chrome.commands` descriptions stay unchanged.
- Repo content in English; UI copy in Vietnamese and English.

## Review Focus

1. **Pre-Plan-3 data:** a Drive file, backup, lookup-cache entry or card saved before Plan 3 (no `extras`, no `language`/`theme`) loads without error and behaves as "not fetched" / default settings. → Task 1 and Task 2 Verify.
2. **Backfill vs. a concurrent edit on another device:** the user's edit survives, the extras are carried over, and the merge stays deterministic and idempotent (`merge(a,b) = merge(b,a)`, `merge(m,m) = m`, same result in the dedupe fold). → Task 3 Verify.
3. **Bad or missing extras from Gemini:** the main lookup result is still shown and saved; only `extras` is dropped (treated as not fetched). A quota error during backfill stops the run without touching cards. → Task 2 and Task 12 Verify.
4. **Long content on small screens and hostile host pages:** 8+ family members, long patterns, at 360 px and inside the lookup popup on a page with aggressive CSS, in both themes; nothing overflows or becomes unreadable. → Task 6, 7 and 8 Verify.
5. **Two web tabs open:** only one syncs at a time, an edit in one tab shows in the other, and a settings change in one tab is not reverted by the other. → Task 5 Verify.

---

### Task 1: Shared contracts (Wave 0, controller)

**Files:**
- Modify: `packages/core/src/types.ts`, `packages/core/src/schemas.ts`, `packages/core/src/modes.ts`, `packages/core/src/index.ts` (append), wherever `DEFAULT_SETTINGS` lives
- Create: `packages/ui/package.json` (name `@english-tool/ui`, same shape as core: source exports, `typecheck` script; deps `preact` 11.3.0, `@english-tool/core` workspace), `packages/ui/tsconfig.json`, `packages/ui/src/index.ts`, `packages/ui/src/i18n.ts`, `packages/ui/src/I18n.tsx`, `packages/ui/src/shared-strings.ts`, `packages/ui/src/theme.ts`, `packages/ui/src/tokens.css` (variable names only, placeholder values)
- Modify: `apps/web/package.json`, `apps/extension/package.json` (add `@english-tool/ui: workspace:*`), `pnpm-lock.yaml` (via `pnpm install`)

**Produces:**
- Core types: `WordFamilyItem { word: string; partOfSpeech: string; meaningVi: string }`, `PrepositionPattern { pattern: string; meaningVi: string; example: string }`, `LookupExtras { wordFamily: WordFamilyItem[]; prepositions: PrepositionPattern[]; singleVerbs: Synonym[] }`. `LookupResult.extras?: LookupExtras` — **absent = not fetched**, present with empty arrays = fetched, none (§5.4).
- `Settings` gains `language: Lang` (`"vi" | "en"`, default `"vi"`) and `theme: ThemeSetting` (`"system" | "light" | "dark"`, default `"system"`); the schema fills defaults when the fields are missing.
- `FieldId` gains `"prepositions" | "wordFamily" | "singleVerbs"`; in `MODES.full` they go after `contextMeaningVi` and before `senses` (§5.4 display order); Compact unchanged.
- `@english-tool/ui`: `defineStrings<K extends string>(s: { vi: Record<K, string>; en: Record<K, string> })` (TS error if key sets differ); `translate(strings, lang, key, params?: Record<string, string | number>): string` with `{name}` interpolation; `I18nProvider({ lang, children })`, `useLang(): Lang`, `useT(strings): (key, params?) => string`; `sharedStrings` (ratings, register names, field labels incl. the three new ones, sync states, common errors); `applyTheme(root: HTMLElement, theme: ThemeSetting): () => void` (sets `data-theme` to `light`/`dark`, follows `prefers-color-scheme` for `system`, returns an unsubscribe); `tokens.css` defining the token names (colours, radius, spacing, shadow, motion) for `[data-theme="light"]` and `[data-theme="dark"]`.

- [ ] Implement the above; `pnpm install`; commit all of it in one commit.
- [ ] **Verify:** typecheck/lint/build pass. Throwaway script: parse a pre-Plan-3 backup JSON and a pre-Plan-3 sync file with the updated schemas → succeeds, settings get defaults, cards have no `extras` (Review Focus 1).

### Task 2: Gemini extras and cache migration (core)

**Files:** Modify `packages/core/src/lookup/gemini.ts`, `packages/core/src/lookup/lookup.ts`; Create `packages/core/src/lookup/extras.ts`; append to `packages/core/src/index.ts`.

**Consumes:** Task 1 types. **Produces:** the lookup Gemini call returns `extras` for words and phrases; `geminiExtras(input: { headword: string; kind: EntryKind; senseKey: string; context: string }, apiKey: string, fetchFn: typeof fetch): Promise<LookupExtras>` (the small backfill call, §5.4; decides itself whether a phrase is a phrasal verb; returns empty arrays for collocations/idioms).

- [ ] Extend the response schema and prompt: `wordFamily` + `prepositions` for `kind: "word"` only; `singleVerbs` only for phrasal verbs (`partOfSpeech: "phrasal verb"`); none for other phrases and sentences. Same request (§4).
- [ ] Validate `extras` separately: if it is missing or invalid, keep the rest of the result and leave `extras` absent (Review Focus 3). Fallback never sets `extras`.
- [ ] Cache: schema-check cached values on read; a cached word/phrase entry without `extras` is a miss **once** when a key is available, then re-cached; without a key the old value is used (§5.4).
- [ ] `geminiExtras` reuses the request/envelope/timeout helpers from `gemini.ts` (export them if needed) and sends the key only in `x-goog-api-key`.
- [ ] **Verify:** throwaway script with a mocked `fetch`: (a) valid response with extras → `extras` set; (b) extras malformed → result kept, no `extras`; (c) old cache entry, key present → one fetch then cached; no key → no fetch; (d) `geminiExtras` for "give up" vs "make a decision" mocks → singleVerbs vs empty.

### Task 3: Merge carry-over rule (core sync)

**Files:** Modify `packages/core/src/sync/merge.ts`.

**Consumes:** Task 1 types. **Produces:** merge behaviour only (no new exports).

- [ ] After the existing content rule picks a winner, if the winner's `data.extras` is absent and the loser has `extras` for the same identity (headword + senseKey), the winner takes the loser's `extras`. Apply in both the per-id merge and the same-identity dedupe fold. Must stay deterministic and idempotent (§5.4).
- [ ] **Verify:** throwaway script: card A (user edit, newer `updatedAt`, no extras) vs card B (older, with extras) → result has A's content + B's extras; swap order → identical; merge result with itself → identical; same via the dedupe fold with two ids (Review Focus 2).

### Task 4: Design system and web shell

**Files:** Modify `packages/ui/src/tokens.css` (real values), append to `packages/ui/src/index.ts`; Create `packages/ui/src/icons.tsx` (inline SVG icon components); Modify `apps/web/src/ui/styles.css`, `apps/web/src/ui/Layout.tsx`, `apps/web/src/ui/Field.tsx`, `apps/web/src/ui/Toast.tsx`, `apps/web/src/main.tsx`, `apps/web/index.html`, `apps/web/src/pages/Settings.tsx` (only a Language + Theme section); Create `apps/web/src/ui/strings.ts`.

**Consumes:** Task 1. **Produces:** the token set and base component classes every later UI task uses (buttons, inputs, chips incl. register chips, cards/surfaces, tags, `kbd`, empty/loading/error state blocks, progress bar); `Icon` components; `Field` renders the three new field ids (read-only lists) and all labels through i18n; the app root wraps `I18nProvider` and calls `applyTheme` from settings, updating live; `<html lang>` follows the language.

- [ ] Design direction per §5.5: calm, card-centred, one accent, neutral surfaces, soft shadows, rounded corners, system font stack, motion off under `prefers-reduced-motion`.
- [ ] Layout: bottom tab bar on phones, side rail on desktop, SVG icons, `aria-current` on the active item, sync status indicator restyled.
- [ ] Field: 🔊 button ≥ 44 px.
- [ ] Settings: Language and Theme controls (save through the existing settings path; Task 11 restyles the rest of the page later).
- [ ] **Verify:** `pnpm look` screenshots of the Review start page at 390 px, 360 px and desktop, in light and dark, vi and en; layout, focus ring and nav look right; switching language/theme updates without reload.

### Task 5: Web multi-tab coordination and data hooks

**Files:** Modify `apps/web/src/storage/idb.ts`, `apps/web/src/state/app.ts`, `apps/web/src/sync/runner.ts`, `apps/web/src/background.ts`; Create `apps/web/src/sync/tabs.ts`.

**Consumes:** Task 1. **Produces:** `useData()` returns `{ ready: boolean; error: Error | null; ... }` (existing fields kept) and pages can rely on it; a cross-tab "data changed" signal that refreshes every tab's data (including a remote change touching only sets); `updateSettings(patch: Partial<Settings>): Promise<void>` that does the read-modify-write under a cross-tab lock. Later page tasks use these.

- [ ] Only one tab runs sync at a time (Web Locks); other tabs get results via BroadcastChannel.
- [ ] Serialize repository writes and the settings read-modify-write across tabs.
- [ ] IndexedDB: handle `onversionchange` (close and reopen), do not cache a rejected open forever.
- [ ] **Verify:** Playwright with two pages on the same origin: only one sync runs (count mocked Drive calls); edit in tab A appears in tab B; change theme in A while B changes display mode → both changes kept (Review Focus 5).

### Task 6: Review redesign and pending hint

**Files:** Modify `apps/web/src/pages/Review.tsx`, `apps/web/src/pages/review/CardView.tsx`, `apps/web/src/pages/review/Start.tsx`, `apps/web/src/pages/review/useRevealKey.ts`, `apps/web/src/pages/review.css`; Create `apps/web/src/pages/review/strings.ts`.

**Consumes:** Task 4 (tokens, Field, icons), Task 5 (`useData().ready/error`).

- [ ] Start: due count, filters, and the pending hint "N cards are waiting for Gemini data. Add a Gemini key to review them." with a link to Settings (§5.5), shown when pending cards exist.
- [ ] Session: large card, flip transition (none under reduced motion), progress bar, rating buttons with next interval and `kbd` hint, session-end screen.
- [ ] Fix: session stuck after a failed rating; pressing E (edit) loses the session (return to the same position).
- [ ] **Verify:** screenshots (front, back in Full and Compact, both directions, end screen, pending hint) at 360 px and desktop, both themes, both languages; a card with 8+ family members and long patterns does not overflow (Review Focus 4); keyboard-only run through a session.

### Task 7: Cards list and card edit redesign

**Files:** Modify `apps/web/src/pages/Cards.tsx`, `apps/web/src/pages/CardEdit.tsx`, `apps/web/src/pages/cards.css`; Create `apps/web/src/pages/cards-strings.ts`.

**Consumes:** Task 4, Task 5.

- [ ] Restyle list and edit page; set labels show the set name, never `set:<uuid>`; new fields shown read-only on the edit page; shortcut for delete; empty/loading/error states.
- [ ] **Verify:** screenshots at 360 px and desktop, both themes and languages, including a card with long extras (Review Focus 4).

### Task 8: Extension lookup popup and PDF viewer

**Files:** Modify `apps/extension/src/ui/LookupPopup.tsx`, `apps/extension/src/ui/fields.tsx`, `apps/extension/src/ui/styles.css`, `apps/extension/src/capture/mount.tsx`, `apps/extension/src/entrypoints/pdf-viewer/main.ts`, `apps/extension/src/entrypoints/pdf-viewer/viewer.css`; Create `apps/extension/src/ui/strings.ts`.

**Consumes:** Task 1 (settings via the existing `get-settings` message), Task 4 (tokens, icons).

- [ ] Popup uses the shared tokens inside its shadow root; theme applied to the shadow host via `applyTheme`, never the host page; language from settings.
- [ ] Render the three new sections in Full mode; Compact unchanged ("Show all" reveals them).
- [ ] PDF viewer chrome follows theme and language; the page canvas is not recoloured.
- [ ] **Verify:** `pnpm look` on a normal page and on a page with aggressive global CSS, selecting "depend" and "give up" with mocked lookup data (long extras), both themes (Review Focus 4); PDF viewer screenshot in dark.

### Task 9: Extension options split and toolbar popup

**Files:** Replace `apps/extension/src/entrypoints/options/App.tsx` with per-section components under `apps/extension/src/entrypoints/options/` (Account, Gemini key, display & lookup, language & theme, backup); Modify `apps/extension/src/entrypoints/options/main.tsx`, `apps/extension/src/entrypoints/popup/App.tsx`, `apps/extension/src/entrypoints/popup/main.tsx`, `apps/extension/src/ui/page.css`; Create `apps/extension/src/entrypoints/options/strings.ts`, `apps/extension/src/entrypoints/popup/strings.ts`.

**Consumes:** Task 1, Task 4.

- [ ] Options page gains Language and Theme; every string through i18n; theme applied live.
- [ ] Behaviour of existing sections unchanged (pure split + restyle).
- [ ] **Verify:** screenshots of options and toolbar popup, both themes and languages; change language in options → open lookup popup shows the new language.

### Task 10: Add and Sets redesign

**Files:** Modify `apps/web/src/pages/Add.tsx`, `apps/web/src/pages/Sets.tsx`; Create `apps/web/src/pages/add-strings.ts`, `apps/web/src/pages/sets-strings.ts` (plus a page CSS file if needed).

**Consumes:** Task 4, Task 5.

- [ ] Add: ready gate, trims input, no spurious `setCardSets`, shows the new sections in the lookup result, shortcut for Save.
- [ ] Sets: restyle, shortcuts for create/rename/delete, empty state.
- [ ] **Verify:** screenshots at 360 px and desktop, both themes and languages; add "depend" with mocked Gemini → new sections visible and saved.

### Task 11: Settings and Account redesign

**Files:** Modify `apps/web/src/pages/Settings.tsx`, `apps/web/src/pages/settings/Account.tsx`, `apps/web/src/auth/signin.ts`, `apps/web/src/router.ts`; Create `apps/web/src/pages/settings/strings.ts`.

**Consumes:** Task 4 (incl. its Language/Theme section), Task 5 (`updateSettings`).

- [ ] Restyle all sections (display, lookup, language/theme, Gemini key, backup, account); toast on failed settings save; shortcuts for Account actions.
- [ ] Sign-in fixes: button not stuck disabled after a bfcache Back; no "signed out" flash during the code exchange; `restoreHash` does not override the user's navigation; an abandoned sign-in clears its sessionStorage values.
- [ ] **Verify:** screenshots both themes and languages; mocked sign-in flow (as in Plan 2) passes, including Back from the Google page.

### Task 12: Backfill runner and wiring

**Files:** Create `packages/core/src/cards/backfill.ts`; append to `packages/core/src/index.ts`; Modify `apps/web/src/sync/runner.ts`, `apps/extension/src/background/enrich.ts`, `apps/extension/src/entrypoints/background.ts`.

**Consumes:** Task 2 (`geminiExtras`), Task 3 (merge rule), Task 5 (runner structure). **Produces:** `backfillExtras(repo: CardRepository, deps: { fetchFn: typeof fetch; getApiKey: () => Promise<string | null>; now: () => number }): Promise<number>`.

- [ ] Picks complete, live cards of kind `word` or `phrase` without `extras`, oldest first, max 10 per run; no key → returns 0; stops on quota/auth errors.
- [ ] Re-reads each card before writing and skips it if changed; writes only `data.extras`; the write must not win over a concurrent content edit from another device (§5.4; e.g. do not advance `updatedAt`, relying on Task 3's carry-over to spread it).
- [ ] Runs after pending enrichment on the web (in the sync runner) and in the extension (where `enrichAllPending` runs). Rename the extension's `EnrichDeps` so it no longer shares core's name.
- [ ] **Verify:** throwaway script with mocked fetch: 12 old cards → 10 filled on run 1, 2 on run 2; quota error on card 3 → stops, cards untouched (Review Focus 3); a card edited between read and write is skipped.

---

## Execution Waves

| Wave | Tasks (parallel) | Starts after | Notes |
|---|---|---|---|
| 0 | T1 (controller) | — | creates `packages/ui`, adds workspace deps, owns `pnpm-lock.yaml` |
| 1 | T2, T3, T4, T5 | T1 merged | T2 appends to `core/src/index.ts`; T4 appends to `ui/src/index.ts` |
| 2 | T6, T7, T8, T9 | T6, T7: T4 + T5 merged · T8, T9: T4 merged | |
| 3 | T10, T11, T12 | T10, T11: T4 + T5 merged · T12: T2 + T3 + T5 merged | T12 appends to `core/src/index.ts` |
| gate | controller: screenshot sweep on integration, whole-branch review | all merged | |

**Shared files:** `packages/core/src/index.ts`: append-only (T1, T2, T12). `packages/ui/src/index.ts`: append-only (T1, T4). `apps/web/src/pages/Settings.tsx`: structural — T4 (wave 1, Language/Theme section) before T11 (wave 3). `apps/web/src/sync/runner.ts`: structural — T5 (wave 1) before T12 (wave 3). `packages/ui/src/tokens.css`: T1 (names) then T4 (values), different waves. `pnpm-lock.yaml` and all `package.json`: wave 0 only.
**Hidden edges:** T6/T7/T10/T11 rely on `useData().ready/error` from T5 (restyled pages must use it). T12 relies on T3's carry-over to spread extras without bumping `updatedAt`. T8's verification in another language needs T9's options control — the controller re-checks T8 in both languages at the wave-2 gate.
**Critical path:** 0 → T4/T5 → T6…T9 → T10…T12 → gate: 4 implementation steps instead of 12. T10/T11 could start in wave 2 as soon as T4 + T5 merge if a slot frees up (cap 4 per wave).
