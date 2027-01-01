# Plan 3 — Features and Refactor (Design)

Date: 2027-01-01 · Builds on: `docs/superpowers/specs/2027-01-01-english-tool-design.md` (the main spec), Plans 1 and 2 (both merged to `main`).

## 1. Intent

Plans 1 and 2 delivered a working extension, review web app, Drive sync and auth Worker. Before the tool is handed to a few acquaintances, the owner wants it to be nicer to use and richer in what a lookup teaches:

- a UI in **English or Vietnamese**,
- an explicit **light / dark** choice,
- a **modern, friendly review web app**,
- richer word data: **word family**, **dependent prepositions**, and for phrasal verbs **single-verb equivalents**,
- cleanup of the follow-ups Plan 2 deferred.

**Order and numbering (owner's decision):** this work is **Plan 3**; distribution (CI deploys, release zip, README, privacy page, OAuth Production) becomes **Plan 4** and comes after. Reason: the extension ships as a zip and never auto-updates, so a card-data change after friends install it would meet old extensions that silently drop unknown fields on sync (Zod strips unknown keys) → data loss. Doing every data change while only the owner's devices exist avoids that, and friends get the new UI at first install. The main spec's §6 line "split into 3 plans" is superseded by this order.

## 2. Goals / Non-goals / Anti-goals

**Goals**
1. UI language setting: English or Vietnamese, for every UI string in the web app and the extension (toolbar popup, options page, lookup popup, PDF viewer chrome, toasts, errors).
2. Theme setting: Light / Dark / System, applied in the web app and every extension surface.
3. A redesigned, modern review web app (all pages), mobile-first.
4. Lookup data additions (Gemini only), shown in the extension popup, the web Add page and the card back.
5. "Cards waiting for a Gemini key" hint on the web review start screen.
6. Refactor: multi-tab coordination on the web, split the extension options page, and the Plan 2 web minors listed in §5.6.

**Non-goals**
- Anything in Plan 4 (deploys, release, README, privacy page, CSP, removing `localhost`, OAuth Production).
- Redesigning the extension's layouts. The extension adopts the shared tokens, theme and language so it looks consistent, but its screens keep their structure.
- More than two UI languages. Card *content* language does not change: cards keep `meaningVi` + `definitionEn` in both UI languages (this is a tool for Vietnamese speakers learning English).
- Review without a Gemini key (owner's decision: no key = look up and save only; pending cards stay out of the queue).
- Editing the new data fields by hand (they are shown read-only).
- Core auth/sync minors from the Plan 2 PR that the work below does not touch.

**Anti-goals** (failure even if it works)
- Any data loss: existing cards, backups and the Drive file must still parse; a background fill must never overwrite a user's edit.
- More Gemini calls per lookup (the free tier is limited by requests per day).
- The save shortcut gets slower or asks anything.
- New npm dependencies.
- A redesign that breaks keyboard use, touch targets (≥ 44 px), visible focus, or `prefers-reduced-motion`.

## 3. Constraints

- All CLAUDE.md and `.claude/rules/` rules apply (no tests; strict TS; no `any`; validate external data; core stays environment-agnostic; no new dependencies; secrets rules; extension permission rules; no raw HTML from API/user strings).
- Verification: `pnpm -r typecheck`, `pnpm lint`, `pnpm -r build`, plus Playwright screenshots of the web app and the built extension in **both themes and both languages**, at 390 px, 360 px and desktop width.
- The Drive sync file and backup file stay `version: 1`. New fields are **optional with defaults** in the schemas, so files written before Plan 3 parse unchanged.
- After Plan 3 lands, the owner must update **all** their own devices together (reload the extension, refresh the web). Until then an old extension may strip the new fields; the merge rule in §5.4 makes that heal instead of lose data.

## 4. Approaches (chosen with the owner)

| Decision | Options | Chosen | Why |
|---|---|---|---|
| UI strings | (a) hand-written typed catalogs: one object per language, TS enforces identical key sets · (b) an i18n library (i18next etc.) | **(a)** | 2 languages, ~200 strings; no dependency; a missing translation is a typecheck error |
| Styling | (a) plain CSS with one shared set of design tokens (colour, radius, spacing, shadow, motion) for both themes · (b) Tailwind or a component library | **(a)** | No dependency or build step; builds on the existing CSS variables |
| New lookup data | (a) extend the **same** Gemini call's JSON schema · (b) a second Gemini call | **(a)** | Quota is per request; (a) adds output tokens, not requests. Old cards are backfilled by a small, separate call (§5.4) |

## 5. Decisions

### 5.1 Settings

- `Settings` gains `language: "vi" | "en"` (default `"vi"`) and `theme: "system" | "light" | "dark"` (default `"system"`). Both sync through Drive like the other settings. Schema defaults make old files parse.
- *Claude's call:* keep the existing whole-object `Stamped<Settings>` merge; the lost-update risk between devices is the existing deferred item and is not made worse in a meaningful way. On the web, settings read-modify-write goes under the multi-tab lock (§5.6).
- Both settings apply immediately, without reload, on every open surface (web tabs; extension popup, options, lookup popup, PDF viewer).

### 5.2 Language (i18n)

- Typed catalogs `vi` and `en` with the same key set; a helper `t(key, params?)` with simple `{name}` interpolation. Plurals are handled with separate keys where needed (English "1 card / 3 cards"; Vietnamese has no plural form).
- Strings shared by both apps (field labels, register labels 🗣/📝/🎓 names, rating labels Quên/Khó/Nhớ/Dễ ↔ Again/Hard/Good/Easy, sync states, error messages) live in one shared catalog; app-only strings live with each app.
- Dates and numbers use `Intl` with the chosen language.
- Gemini prompt content is unchanged (it always produces Vietnamese meanings + English definitions).
- *Claude's call:* the extension's manifest name/description and `chrome.commands` descriptions stay as they are (no `_locales`), to avoid manifest churn before Plan 4.
- *Claude's call:* the `lang` attribute of each document follows the setting.

### 5.3 Theme

- Tokens are defined once for light and once for dark; `system` follows `prefers-color-scheme`, `light`/`dark` force it (e.g. a `data-theme` attribute on the root, or on the shadow root host for the lookup popup).
- The lookup popup lives in a Shadow DOM on arbitrary pages: it must apply the chosen theme inside its shadow root without touching the host page. Content scripts cannot read `storage.local` (restricted to trusted contexts), so theme and language reach them through the background (typed, validated messages), as other settings already do.
- The PDF viewer chrome follows the theme; the PDF page canvas is not recoloured.

### 5.4 New lookup data

Shape (*Claude's call*; builder may rename):

- **`wordFamily`** — words only: other members of the family, excluding the headword itself. Each item: `word`, `partOfSpeech`, `meaningVi` (short). Example for `depend`: dependence (n), dependent (adj), independent (adj), dependently (adv).
- **`prepositions`** — words only: dependent prepositions/patterns. Each item: `pattern` (e.g. "depend on sb/sth"), `meaningVi`, `example` (one short sentence). One item per pattern when different prepositions change the meaning. Empty when the word takes none.
- **`singleVerbs`** — phrasal verbs only: single-verb equivalents, shaped like the existing `Synonym` (text, register, meaningVi, definitionEn). Phrasal verbs are identified by Gemini (e.g. `partOfSpeech: "phrasal verb"`); they stay `kind: "phrase"`.
- Phrases, collocations and sentences get none of these (owner: "not needed, just suggest similar ways to say it"), even when a collocation contains a preposition ("interested in"); their existing "alternative ways to say it" synonyms are unchanged. Dependent prepositions are for single words only (owner's words: "if the looked-up entry is a single word").
- The data must distinguish **"not fetched yet"** (cards saved before Plan 3, or fallback data) from **"fetched, none exist"**, so the backfill knows what to fill.
- Fallback (no key / quota) never produces these fields.

**Display**
- New field ids added to the display-mode config (`packages/core/src/modes.ts`): shown in **Full** mode (lookup popup and card back, both directions), not in Compact (reachable via "Show all" in the popup as today).
- *Claude's call:* order on the card back: after the main meaning/definition and context, before synonyms: prepositions, then word family (or single verbs for phrasal verbs).

**Same call**
- The lookup Gemini request asks for the new fields in its existing JSON schema; response validation is extended accordingly. No second request per lookup.

**Lookup cache entries written before Plan 3**
- *Claude's call:* a cached lookup (`lookup-cache:` in `packages/core/src/lookup/lookup.ts`) for a word or phrase whose new fields are "not fetched" counts as a cache miss **once**: it is looked up again with Gemini (when a key is available) and re-cached. Without a key the old cached value is used as is. This bends the main spec's "never call Gemini again" rule one time per old entry; it is a migration, not an extra call per lookup, and it would otherwise be spent by the backfill after saving anyway. Cached values are schema-checked when read, since their shape changes.

**Backfill of old cards**
- Complete cards of kind `word` **and** kind `phrase` whose new fields are "not fetched" are filled in the background with a small Gemini call that asks **only** for the new fields, given headword, kind, sense and latest context. *Claude's call:* old phrase cards are all included because cards saved before Plan 3 cannot be told apart as phrasal verbs (the old prompt said only `partOfSpeech: "verb"`, and the field is hand-editable); the backfill call itself answers whether it is a phrasal verb and returns single verbs or "none" (a collocation or idiom gets "none" and is marked fetched). This is one request per old word/phrase card, one time, capped per run. It never changes headword, sense, meanings, register, schedules or identity.
- Runs on the same triggers as pending enrichment (web: after sync and after Add; extension: where `enrichAllPending` runs), after pending enrichment, capped per run (*Claude's call:* 10 cards), only with a key, stopping on quota errors.
- Local safety: like enrichment, re-read the card before writing and skip it if it changed meanwhile.
- **Cross-device safety (merge rule):** a backfill must never overwrite a user's edit made on another device. *Claude's call:* the per-card merge keeps its content rule, then, if the winning side's new fields are "not fetched" and the losing side has them for the same identity, the winner takes them. The backfill write itself should not be able to win over a concurrent content edit (e.g. it must not look newer than that edit). The merge stays deterministic and idempotent, and the rule applies wherever cards are merged (both the per-id merge and the same-identity dedupe fold in `packages/core/src/sync/merge.ts`). Exact mechanics are the builder's, within these constraints.

### 5.5 Review web app redesign

Direction (*Claude's call*, owner delegated the aesthetics):
- Calm, card-centred, generous whitespace; one accent colour; neutral surfaces; soft shadows and rounded corners; system font stack (no web-font download).
- Register shown as small coloured chips; parts of speech as subtle tags.
- Review session: a large card with a flip transition (none under `prefers-reduced-motion`), a progress bar, rating buttons showing their next interval and shortcut key, a clear session-end screen.
- Navigation: bottom tab bar on phones, side rail on desktop; inline SVG icons drawn in-repo instead of emoji (no icon library).
- Every page gets designed empty, loading and error states. The review start screen shows the **pending hint**: "N cards are waiting for Gemini data. Add a Gemini key to review them." with a link to Settings (also correct when a key exists but the quota is exhausted).
- Keyboard shortcuts keep working and are discoverable (visible `kbd` hints on desktop).
- Set labels show the set name, never `set:<uuid>`.
- Pages covered: Review (start, session, end), Cards list, Card edit, Add, Sets, Settings (incl. Account, language, theme, Gemini key).
- The extension adopts the same tokens, theme and language; layout changes there only where needed to stay readable in dark mode.

### 5.6 Refactor

- **Multi-tab web coordination:** only one tab runs sync at a time (Web Locks), tabs tell each other about data changes so each refreshes its UI (BroadcastChannel), and repository writes plus the settings read-modify-write are serialized across tabs. Handle IndexedDB `onversionchange` and a rejected open not being cached forever.
- **Extension options page:** split `apps/extension/src/entrypoints/options/App.tsx` (569 lines) into per-section components (Account, Gemini key, display/lookup settings, language/theme, backup). Rename the extension's `EnrichDeps` so it no longer shares a name with core's.
- **Web minors the redesign touches** (from the Plan 2 PR's deferred list): `useData` error handling and ready flag; toast on failed settings save; review session stuck after a failed rating; pressing E loses the session; 🔊 button under 44 px; missing shortcuts (Add "Save", CardEdit delete, Sets actions, Account); Add has no ready gate, no `aria-current`, a spurious `setCardSets`, and does not trim input; a remote change that touches only sets does not refresh the UI; sign-in button stays disabled after a bfcache Back; "signed out" flashes during the code exchange; `restoreHash` can override user navigation; an abandoned sign-in leaves values in sessionStorage.

## 6. Left to the builder

- File layout of catalogs, tokens and theme helpers. If a new workspace package (e.g. `packages/ui`, DOM-aware, shared by web and extension) is the cleanest home, that is allowed — it is not a new npm dependency — but `packages/core` must stay DOM-free.
- Exact token values, spacing scale, icon set, animation timings.
- Exact field names and Zod shapes for the new data; the Gemini prompt wording for them.
- The merge mechanics in §5.4 within the stated constraints.
- Task breakdown and ordering.

## 7. Owner checks after Plan 3

- Update all own devices together (extension reload, web refresh).
- Look at the redesigned web app on a phone and on desktop, in both themes and both languages.
- Look up `depend` (word family + prepositions) and `give up` (single verbs); look up a collocation and confirm nothing new appears and its alternative ways to say it are unchanged. Confirm an older card gains the new sections after a sync with a key.
