# Plan 1 — Foundation, Core & Extension Capture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome extension where the user selects a word/phrase/sentence on any web page or PDF, sees a Gemini-powered (or fallback) lookup in a popup, and saves it as a card stored locally — with a settings page, sets, and JSON export/import.

**Architecture:** pnpm monorepo. `packages/core` holds all environment-agnostic logic (types, schemas, Gemini + fallback lookup, card identity/merge, FSRS scheduling, display-mode config) with storage and `fetch` injected. `apps/extension` (WXT + Preact) wires core to the browser: a background service worker owns all network calls, secrets and storage; a content script (and the bundled PDF.js viewer) only captures selections and renders the popup in a Shadow DOM.

**Tech Stack:** Node ≥ 20, pnpm, TypeScript (strict), WXT, Preact, zod, ts-fsrs, pdfjs-dist, ESLint, Playwright (dev-only, screenshots).

**Spec:** `docs/superpowers/specs/2027-01-01-english-tool-design.md`

**Follow-up plans (not in scope here):** Plan 2 — review web app + Google Drive sync + auth Worker (the web review UI, FSRS review sessions, flip direction, sign-in). Plan 3 — distribution (GitHub Pages deploy, release zip, README).

## Global Constraints

- **No automated tests** (CLAUDE.md). Every "verify" step is typecheck / lint / build / a Playwright screenshot looked at by the implementer.
- All project files in English; UI copy in Vietnamese where the spec gives Vietnamese strings (rating buttons `Quên / Khó / Nhớ / Dễ`, toast `Đã lưu ✓`), otherwise English.
- Dependencies allowed by this plan (approved with the plan): `wxt`, `preact`, `@preact/preset-vite`, `zod`, `ts-fsrs`, `pdfjs-dist`, `typescript`, `eslint` + `typescript-eslint`, `playwright`. Anything else → ask first.
- Register labels: `common` 🗣 Thông dụng · `formal` 📝 Trang trọng · `academic` 🎓 Học thuật · `unclassified` (fallback, filled later).
- Card identity = `headword + "|" + senseKey` (headword = lemma for words, normalized text for phrases/sentences).
- Looking up an entry already stored with the same identity rates its English→Vietnamese schedule `Again` — at most once per card per local day, skipped if the card has never been reviewed.
- The save shortcut never asks anything and never waits for the network.
- Secrets (Gemini key) live only in the background; never in content scripts, logs, URLs. Gemini key sent via `x-goog-api-key` header.
- Max selection length: 500 characters (longer → popup shows "Đoạn chọn quá dài (tối đa 500 ký tự)" and does nothing else).
- Browser shortcuts (`chrome.commands`): `save-selection` = `Alt+Shift+S`, `lookup-selection` = `Alt+Shift+L` (was `Alt+Shift+D`, which Chrome refuses to assign). In-popup keys: `S` save, `F` full/compact toggle, `P` toggle "I want to use this word", `Esc` close.

## Review Focus

No tests exist, so each line below is checked by hand (Playwright screenshot or manual action) in the task named.

1. **Lookup fails** (no key, invalid key → 400/403, quota → 429, malformed JSON, offline) → popup still shows fallback meaning or "đang chờ" state, never a blank/broken popup. *Checked in Task 5 and Task 8.*
2. **Save while offline / before lookup finishes** → card saved as `pending`, enriched automatically later (retry on next background wake and every 15 min via `chrome.alarms`). *Task 8.*
3. **Selection in odd places** (inside `<input>`/`<textarea>`/`contenteditable`, across multiple elements, inside the popup itself) → no popup for form fields and the popup itself; multi-element selections work. *Task 9.*
4. **Hostile/odd host pages** (dark background, aggressive global CSS, strict CSP) → popup looks identical because styles live in the shadow root. *Task 9 screenshot on two contrasting sites.*
5. **Same word, different sense** (`establish` = "prove" vs "set up") → two separate cards; same sense again → context appended, no duplicate. *Task 6 (script check) and Task 9 (manual).*

---

## File Structure

```
package.json                     # workspace root scripts: typecheck, lint, build, look
pnpm-workspace.yaml
tsconfig.base.json
eslint.config.js
tools/look.ts                    # Playwright screenshot tool (loads built extension)
packages/core/
  package.json  tsconfig.json
  src/index.ts                   # re-exports
  src/types.ts                   # domain types (Card, LookupResult, Settings, ...)
  src/schemas.ts                 # zod schemas for external data + export file
  src/text.ts                    # normalize, classify kind, local-day helper
  src/kv.ts                      # KeyValueStore interface + in-memory impl
  src/lookup/gemini.ts           # Gemini client + prompt + response schema
  src/lookup/fallback.ts         # translate + dictionary fallback
  src/lookup/errors.ts           # LookupError kinds
  src/lookup/lookup.ts           # orchestrator with cache
  src/cards/repository.ts        # CardRepository over KeyValueStore
  src/cards/service.ts           # saveCapture, enrichPending, applyLookupLapse, sets
  src/cards/identity.ts          # cardKey, findByIdentity
  src/schedule.ts                # ts-fsrs wrapper
  src/modes.ts                   # display-mode field config
  src/backup.ts                  # export/import JSON
apps/extension/
  package.json  tsconfig.json  wxt.config.ts
  src/messages.ts                # typed message contracts content<->background
  src/entrypoints/background.ts
  src/entrypoints/content/index.ts
  src/entrypoints/pdf-viewer/index.html + main.ts
  src/entrypoints/options/index.html + main.tsx + App.tsx
  src/entrypoints/popup/index.html + main.tsx + App.tsx
  src/capture/selection.ts       # read selection, context sentence, guards
  src/capture/mount.ts           # Shadow-root UI mount used by content + pdf viewer
  src/ui/LookupPopup.tsx         # popup component (full/compact)
  src/ui/fields.tsx              # renders a FieldId from a LookupResult
  src/ui/styles.css              # popup styles (shadow-root scoped)
  src/background/router.ts       # message handling + sender checks
  src/background/storage.ts      # browser.storage-backed KeyValueStore + access level
  src/background/enrich.ts       # pending-card retry (alarms)
  src/background/pdf.ts          # declarativeNetRequest redirect rule
```

---

### Task 0: Environment prerequisite (user action)

- [x] **Step 1:** User installs Node.js LTS (≥ 20) and runs `corepack enable`.
- [x] **Step 2: Verify** — `node --version` prints `v20` or higher; `pnpm --version` prints a version.

---

### Task 1: Monorepo scaffold + tooling + screenshot tool

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.js`, `tools/look.ts`, `packages/core/{package.json,tsconfig.json,src/index.ts}`, `apps/extension/{package.json,tsconfig.json,wxt.config.ts}`, `apps/extension/src/entrypoints/background.ts` (stub logging nothing), `apps/extension/src/entrypoints/popup/{index.html,main.tsx,App.tsx}` (stub "English Tool")

**Interfaces:**
- Produces: root scripts `pnpm typecheck` (`pnpm -r typecheck`), `pnpm lint`, `pnpm build` (`pnpm -r build`), `pnpm look <url> <out.png>`; package names `@english-tool/core`, `@english-tool/extension`.

- [x] **Step 1:** Create workspace: `pnpm-workspace.yaml` lists `packages/*`, `apps/*`. `tsconfig.base.json`: `strict: true`, `noUncheckedIndexedAccess: true`, `module: "ESNext"`, `moduleResolution: "Bundler"`, `target: "ES2022"`, `jsx: "react-jsx"`, `jsxImportSource: "preact"`.
- [x] **Step 2:** `packages/core` exports from `src/index.ts`; scripts `typecheck: tsc --noEmit`. Consumed by the extension via `"@english-tool/core": "workspace:*"` (source import, no build step).
- [x] **Step 3:** Scaffold `apps/extension` with WXT (`srcDir: "src"`, Preact via `@preact/preset-vite` in `vite` config). In `wxt.config.ts` set manifest `name: "English Tool"`, `permissions: ["storage", "alarms", "declarativeNetRequest"]`, and a placeholder comment for the fixed `key` (added in Plan 2 when OAuth arrives). Scripts: `dev`, `build`, `zip`, `typecheck` (`wxt prepare && tsc --noEmit`).
- [x] **Step 4:** ESLint flat config with `typescript-eslint` recommended + `no-restricted-properties` banning `innerHTML`/`outerHTML` assignment and `insertAdjacentHTML`.
- [x] **Step 5:** `tools/look.ts` — `pnpm look <url> <out.png> [--mobile]`: `chromium.launchPersistentContext(tmpDir, { channel: "chromium", args: ["--disable-extensions-except=<ext>", "--load-extension=<ext>"] })` with `<ext> = apps/extension/.output/chrome-mv3`; opens the URL, waits for network idle, optional `--select "<text>"` that selects the first occurrence of the text and dispatches `mouseup`, waits 2 s, screenshots full page. Run with `node --experimental-strip-types` or `tsx` (pick whichever needs no extra dependency: `node --experimental-strip-types` on Node ≥ 22, else add a `.mjs` file instead).
- [x] **Step 6: Verify** — `pnpm install && pnpm typecheck && pnpm lint && pnpm build` all exit 0; `pnpm look https://example.com shots/t1.png` writes a PNG; open it with the Read tool and confirm the page rendered.
- [x] **Step 7: Commit** — `chore: scaffold pnpm monorepo, WXT extension, screenshot tool`.

---

### Task 2: Core domain types, schemas, text helpers, KV store

**Files:**
- Create: `packages/core/src/{types.ts,schemas.ts,text.ts,kv.ts}`; modify `src/index.ts`

**Interfaces — Produces (exact):**
```ts
// types.ts
export type Register = "common" | "formal" | "academic" | "unclassified";
export type EntryKind = "word" | "phrase" | "sentence";
export interface Synonym { text: string; register: Register; meaningVi: string; definitionEn: string }
export interface SenseGroup { senseKey: string; label: string; meaningVi: string; definitionEn: string; synonyms: Synonym[] }
export interface Example { text: string; register: Register }
export interface LookupResult {
  kind: EntryKind; headword: string; partOfSpeech: string | null; ipa: string | null; audioUrl: string | null;
  register: Register; meaningVi: string; definitionEn: string;
  contextSenseKey: string;           // which SenseGroup the context sentence uses
  contextMeaningVi: string; contextDefinitionEn: string;
  senses: SenseGroup[]; examples: Example[]; source: "gemini" | "fallback";
}
export interface CaptureContext { sentence: string; formSeen: string; sourceUrl: string; sourceTitle: string; seenAt: number }
export interface Capture { text: string; context: CaptureContext }
export interface Card {
  id: string; headword: string; senseKey: string; kind: EntryKind;
  status: "pending" | "complete"; data: LookupResult | null;
  contexts: CaptureContext[];        // newest last
  setIds: string[]; productive: boolean;
  schedules: { recognition: ScheduleState; production: ScheduleState | null };
  lastLookupLapseDay: string | null; // "YYYY-MM-DD" local day
  createdAt: number; updatedAt: number; deletedAt: number | null;
}
export interface CardSet { id: string; name: string; createdAt: number; updatedAt: number; deletedAt: number | null }
export type DisplayMode = "full" | "compact";
export type LookupTrigger = "auto" | "shortcut";
export interface Settings { displayMode: DisplayMode; lookupTrigger: LookupTrigger; activeSetId: string | null }
export interface ScheduleState {   // JSON-safe mirror of a ts-fsrs Card (dates as epoch ms)
  due: number; stability: number; difficulty: number; elapsedDays: number; scheduledDays: number;
  reps: number; lapses: number; state: 0 | 1 | 2 | 3; lastReview: number | null;
}
```
```ts
// text.ts
export function normalizeText(s: string): string            // trim, collapse whitespace, strip surrounding punctuation/quotes
export function classifyKind(s: string): EntryKind          // 1 token → word; ends with .?! or ≥ 8 tokens → sentence; else phrase
export function localDay(ts: number): string                // "YYYY-MM-DD" in local time
export const MAX_SELECTION = 500;
// kv.ts
export interface KeyValueStore { get<T>(key: string): Promise<T | undefined>; set<T>(key: string, value: T): Promise<void>; remove(key: string): Promise<void> }
export function memoryStore(): KeyValueStore
// schemas.ts
export const LookupResultSchema: z.ZodType<LookupResult>
export const BackupFileSchema   // { version: 1, exportedAt: number, cards: Card[], sets: CardSet[], settings: Settings }
```

- [x] **Step 1:** Install `zod`, `ts-fsrs` in core. Write the files above. Conversion between `ScheduleState` and ts-fsrs `Card` lives in Task 4.
- [x] **Step 2: Verify** — `pnpm typecheck && pnpm lint` exit 0.
- [x] **Step 3: Commit** — `feat(core): domain types, schemas, text helpers, kv store`.

---

### Task 3: Display-mode configuration

**Files:** Create `packages/core/src/modes.ts`

**Interfaces — Produces:**
```ts
export type FieldId = "headword" | "partOfSpeech" | "ipa" | "register" | "meaningVi" | "contextMeaningVi"
  | "definitionEn" | "contextSentence" | "senses" | "examples";
export type Direction = "recognition" | "production";   // EN→VI, VI→EN
export interface ModeConfig { id: DisplayMode; lookup: FieldId[]; front: Record<Direction, FieldId[]>; back: Record<Direction, FieldId[]> }
export const MODES: Record<DisplayMode, ModeConfig>;
```

- [x] **Step 1:** Fill `MODES` exactly from spec 5.3:
  - `full.lookup` = `headword, partOfSpeech, ipa, register, meaningVi, definitionEn, contextSentence, contextMeaningVi, senses, examples`
  - `compact.lookup` = `headword, meaningVi`
  - both modes: `front.recognition` = `headword, partOfSpeech, ipa`; `front.production` = `contextMeaningVi, partOfSpeech`
  - `full.back.recognition` = full lookup list; `full.back.production` = `headword, partOfSpeech, ipa` + full lookup list (no duplicates)
  - `compact.back.recognition` = `contextMeaningVi, contextSentence`; `compact.back.production` = `headword, partOfSpeech, ipa, contextSentence`
- [x] **Step 2: Verify** — `pnpm typecheck` exit 0.
- [x] **Step 3: Commit** — `feat(core): display mode field config`.

---

### Task 4: Scheduling wrapper

**Files:** Create `packages/core/src/schedule.ts`

**Interfaces — Produces:**
```ts
export type Rating = "again" | "hard" | "good" | "easy";
export function newSchedule(now: number): ScheduleState
export function rate(state: ScheduleState, rating: Rating, now: number): ScheduleState
export function isDue(state: ScheduleState, now: number): boolean
export function hasBeenReviewed(state: ScheduleState): boolean   // reps > 0
```

- [x] **Step 1:** Wrap `ts-fsrs` (`fsrs()` with default params, `createEmptyCard`, `repeat`/`next`). Map ratings to `Rating.Again/Hard/Good/Easy`. Store dates as epoch ms in the returned object so it is JSON-safe; convert at the boundary.
- [x] **Step 2: Verify** — `pnpm typecheck` exit 0.
- [x] **Step 3: Commit** — `feat(core): FSRS scheduling wrapper`.

---

### Task 5: Lookup — Gemini, fallback, cache, orchestrator

**Files:** Create `packages/core/src/lookup/{errors.ts,gemini.ts,fallback.ts,lookup.ts}`

**Interfaces — Produces:**
```ts
// errors.ts
export type LookupErrorKind = "no-key" | "invalid-key" | "quota" | "offline" | "bad-response";
export class LookupError extends Error { constructor(public kind: LookupErrorKind, message: string) }
// gemini.ts
export const GEMINI_MODEL = "gemini-flash-lite-latest"; // verify the current Flash-Lite id at ai.google.dev/gemini-api/docs/models before coding
export function geminiLookup(input: { text: string; context: string }, apiKey: string, fetchFn: typeof fetch): Promise<LookupResult>
// fallback.ts
export function fallbackLookup(input: { text: string; context: string }, fetchFn: typeof fetch): Promise<LookupResult>
// lookup.ts
export interface LookupDeps { fetchFn: typeof fetch; getApiKey: () => Promise<string | null>; cache: KeyValueStore }
export function lookup(input: { text: string; context: string }, deps: LookupDeps): Promise<LookupResult>
export function cacheKey(text: string, context: string): string   // normalizeText(text).toLowerCase() + "|" + djb2(normalizeText(context))
```

- [x] **Step 1: Gemini client.** `POST https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, header `x-goog-api-key`, body with `generationConfig: { responseMimeType: "application/json", responseSchema }` (schema mirrors `LookupResult` minus `source`). Parse with `LookupResultSchema` (inject `source: "gemini"`). Status mapping: 400/401/403 → `invalid-key`, 429 → `quota`, `TypeError` from fetch → `offline`, schema failure → `bad-response`. Never include the key in error messages.
  Prompt (exact copy, English):
  ```
  You are an English–Vietnamese vocabulary assistant for a Vietnamese learner.
  Selected text: "{text}"
  Context sentence: "{context}"
  Return JSON only. Rules:
  - kind: "word" for a single word, "phrase" for a multi-word expression, "sentence" for a full sentence.
  - headword: the lemma for words (e.g. "establishes" -> "establish"); the cleaned text for phrases/sentences.
  - meaningVi: concise Vietnamese meanings (all common senses, separated by "; "). definitionEn: one short English learner's-dictionary definition of the main sense.
  - senses: group meanings by sense. senseKey: 1–3 lowercase English words naming the sense (e.g. "prove", "set up"); stable for the same sense across contexts.
  - contextSenseKey / contextMeaningVi / contextDefinitionEn: the sense used in the context sentence.
  - register for the headword, every synonym and every example: "common" = natural in everyday speech; "formal" = less common, formal writing or speech; "academic" = mainly academic papers or exam writing.
  - synonyms: 2–5 per sense, each with meaningVi and definitionEn. For phrases/sentences, synonyms are alternative ways to say the same thing.
  - examples: 2 short example sentences with different registers.
  - ipa: IPA for words, null otherwise. partOfSpeech: e.g. "verb", null for sentences. audioUrl: null.
  ```
- [x] **Step 2: Fallback.** Vietnamese via `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=<text>` (join the translated segments). For `kind === "word"` also `https://api.dictionaryapi.dev/api/v2/entries/en/<word>` → first definition, first phonetic text, first non-empty audio URL, part of speech. Result: `register: "unclassified"`, `senses: []`, `examples: []`, `contextSenseKey: ""`, `contextMeaningVi = meaningVi`, `source: "fallback"`. Validate both responses with zod; on failure of both → throw `offline`/`bad-response`.
- [x] **Step 3: Orchestrator.** Cache hit → return. Key present → Gemini; on `quota`/`offline`/`bad-response`/`invalid-key` → fallback. No key → fallback. Cache only `source: "gemini"` results (fallback results must be upgraded later). Cache holds at most 500 entries (store an insertion-ordered key list; drop oldest).
- [x] **Step 4: Verify** — `pnpm typecheck && pnpm lint` exit 0. Then a throwaway script (not committed) `node --experimental-strip-types scratch-lookup.ts` calling `lookup` with a real key from the env var `GEMINI_API_KEY` for `establishes` in "The study establishes a clear link between sleep and memory." → prints a result whose `headword` is `establish`, `contextSenseKey` relates to "prove/show", every synonym has a `register`. Run it again with an invalid key → prints a `source: "fallback"` result. Delete the script.
- [x] **Step 5: Commit** — `feat(core): Gemini lookup with fallback and cache`.

---

### Task 6: Cards — identity, repository, service, sets, backup

**Files:** Create `packages/core/src/cards/{identity.ts,repository.ts,service.ts}`, `packages/core/src/backup.ts`

**Interfaces — Produces:**
```ts
// identity.ts
export function cardKey(headword: string, senseKey: string): string   // lowercase headword + "|" + senseKey
// repository.ts  (keys: "cards:v1" → Record<id, Card>, "sets:v1" → Record<id, CardSet>, "settings:v1" → Settings)
export interface CardRepository {
  all(): Promise<Card[]>; get(id: string): Promise<Card | undefined>; put(card: Card): Promise<void>;
  findByKey(headword: string, senseKey: string): Promise<Card | undefined>;   // ignores deleted
  allSets(): Promise<CardSet[]>; putSet(set: CardSet): Promise<void>;
  getSettings(): Promise<Settings>; putSettings(s: Settings): Promise<void>;
}
export function createRepository(kv: KeyValueStore): CardRepository
export const DEFAULT_SETTINGS: Settings  // { displayMode: "full", lookupTrigger: "auto", activeSetId: null }
// service.ts
export function saveCapture(repo: CardRepository, capture: Capture, result: LookupResult | null, now: number): Promise<{ card: Card; created: boolean }>
export function enrichPending(repo: CardRepository, cardId: string, result: LookupResult, now: number): Promise<Card>
export function applyLookupLapse(repo: CardRepository, result: LookupResult, now: number): Promise<Card | null>
export function setProductive(repo: CardRepository, cardId: string, on: boolean, now: number): Promise<Card>
export function createSet(repo: CardRepository, name: string, now: number): Promise<CardSet>
export function renameSet(repo: CardRepository, id: string, name: string, now: number): Promise<CardSet>
export function deleteSet(repo: CardRepository, id: string, now: number): Promise<void>   // tombstone + remove id from cards
// backup.ts
export function exportBackup(repo: CardRepository, now: number): Promise<string>          // JSON string, BackupFileSchema
export function importBackup(repo: CardRepository, json: string, now: number): Promise<{ cards: number; sets: number }>
```

- [x] **Step 1: `saveCapture` rules.**
  - `result === null` → new `pending` card: `headword = normalizeText(capture.text)`, `senseKey = ""`, `kind = classifyKind(text)`.
  - `result` present → look up `findByKey(result.headword, result.contextSenseKey)`. Found → append `capture.context` to `contexts` (skip if the same sentence is already there), `created: false`. Not found → new `complete` card.
  - New cards: `id = crypto.randomUUID()`, `setIds = activeSetId ? [activeSetId] : []`, `productive = false`, `schedules.recognition = newSchedule(now)`, `production = null`.
- [x] **Step 2: `enrichPending`** — set `data`, `headword`, `senseKey = result.contextSenseKey`, `status: "complete"`; if another non-deleted card now has the same key, merge into it (append contexts, union `setIds`, OR `productive`) and tombstone the pending card; return the surviving card.
- [x] **Step 3: `applyLookupLapse`** — find by key; return `null` if none, if `!hasBeenReviewed(recognition)`, or if `lastLookupLapseDay === localDay(now)`. Otherwise `rate(recognition, "again", now)`, set `lastLookupLapseDay`, return card.
- [x] **Step 4: `setProductive`** — on: `production = production ?? newSchedule(now)`; off: keep the stored schedule but `productive = false` (review ignores it).
- [x] **Step 5: Backup** — import validates with `BackupFileSchema`; merges by id keeping the record with the larger `updatedAt`.
- [x] **Step 6: Verify** — `pnpm typecheck && pnpm lint` exit 0. Throwaway script (not committed) using `memoryStore()`: save `establish` with contextSenseKey `prove` twice with different sentences → 1 card with 2 contexts; save with `set up` → 2 cards; save `null` result then `enrichPending` to `prove` → still 2 cards. Review Focus #5 confirmed. Delete the script.
- [x] **Step 7: Commit** — `feat(core): card identity, service, sets and backup`.

---

### Task 7: Extension background — storage, messages, router

**Files:** Create `apps/extension/src/messages.ts`, `src/background/{storage.ts,router.ts}`; modify `src/entrypoints/background.ts`

**Interfaces — Produces:**
```ts
// messages.ts — discriminated unions, validated with zod in the router
export type Request =
  | { type: "lookup"; text: string; context: string }
  | { type: "save"; capture: Capture; result: LookupResult | null }
  | { type: "set-productive"; cardId: string; on: boolean }
  | { type: "get-settings" }
  | { type: "find-card"; headword: string; senseKey: string };
export type ResponseOf<R extends Request> =   // per type: lookup → LookupResult, save → { card; created }, set-productive → Card,
  /* mapped type */ unknown;                    // get-settings → Settings, find-card → Card | null; any of them may be { error: LookupErrorKind }
export function send<R extends Request>(req: R): Promise<ResponseOf<R>>   // wrapper over browser.runtime.sendMessage
// storage.ts
export function extensionStore(): KeyValueStore     // browser.storage.local
export async function lockStorageToTrustedContexts(): Promise<void>
export const GEMINI_KEY_STORAGE_KEY = "secret:geminiKey";
```

- [x] **Step 1:** Background on startup: `lockStorageToTrustedContexts()` (`browser.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })`), create repository + lookup deps (`getApiKey` reads `GEMINI_KEY_STORAGE_KEY`; cache uses the same store under prefix `cache:`).
- [x] **Step 2:** Router: reject unless `sender.id === browser.runtime.id`; validate payload with zod; `lookup` → `lookup()` then `applyLookupLapse()`; `save` → `saveCapture()`; errors returned as `{ error: LookupErrorKind }`, never thrown across the boundary.
- [x] **Step 3: Verify** — `pnpm typecheck && pnpm lint && pnpm build` exit 0.
- [x] **Step 4: Commit** — `feat(extension): background storage and message router`.

---

### Task 8: Pending enrichment + save shortcut

**Files:** Create `apps/extension/src/background/enrich.ts`; modify `background.ts`, `wxt.config.ts`

**Interfaces:**
- Consumes: `enrichPending`, `lookup`, `CardRepository`.
- Produces: `enrichAllPending(repo, deps, now): Promise<number>`; manifest `commands` `save-selection` (`Alt+Shift+S`) and `lookup-selection` (`Alt+Shift+L`); background forwards a command to the active tab as `{ type: "command", name }` via `browser.tabs.sendMessage`.

- [x] **Step 1:** `enrichAllPending` loops pending cards (oldest first, max 20 per run), calls `lookup` with the card's latest context; on success `enrichPending`; on `quota`/`offline` stop the run.
- [x] **Step 2:** Run it on `runtime.onStartup`, after every `save` of a pending card, and on a `chrome.alarms` alarm `enrich` every 15 minutes.
- [x] **Step 3: Verify** — `pnpm build`; load the extension (`pnpm --filter @english-tool/extension dev`), set DevTools Network to Offline, save a word with `Alt+Shift+S` → toast `Đã lưu ✓` appears immediately; go online and trigger the alarm (or reload extension) → the card becomes `complete` (inspect storage in the service-worker DevTools). Review Focus #1/#2.
- [x] **Step 4: Commit** — `feat(extension): pending enrichment and save shortcut`.

---

### Task 9: Content script — selection capture + lookup popup

**Files:** Create `apps/extension/src/capture/{selection.ts,mount.ts}`, `src/ui/{LookupPopup.tsx,fields.tsx,styles.css}`, `src/entrypoints/content/index.ts`

**Interfaces — Produces:**
```ts
// selection.ts
export interface SelectionInfo { text: string; context: string; rect: DOMRect }
export function readSelection(doc: Document): SelectionInfo | null   // null for empty, >MAX_SELECTION (handled by caller), inside input/textarea/[contenteditable], or inside our shadow host
export function extractContextSentence(range: Range): string          // sentence around the selection from the common ancestor's textContent, max 300 chars
// mount.ts
export function mountCapture(ctx: ContentScriptContext | null, doc: Document): void   // wires listeners + shadow UI; used by content script and pdf viewer
// LookupPopup.tsx
export function LookupPopup(props: { info: SelectionInfo; mode: DisplayMode; onClose: () => void }): JSX.Element
// fields.tsx
export function Field(props: { id: FieldId; result: LookupResult; context: string }): JSX.Element | null
```

- [x] **Step 1:** `mountCapture` uses WXT `createShadowRootUi` (`cssInjectionMode: "ui"`, `isolateEvents: true`) when `ctx` is given (content script); with `ctx === null` (our own PDF viewer page) it renders into a plain fixed-position container with the same stylesheet. Positions near `rect`. Trigger: `lookupTrigger === "auto"` → on `mouseup` with a valid selection open the popup and request lookup; `"shortcut"` → show a 24 px icon button next to the selection; click or `lookup-selection` command opens the popup. `save-selection` command saves the current selection immediately (with the cached result if the popup already has one, else `null`) and shows the toast `Đã lưu ✓` for 1.5 s.
- [x] **Step 2:** `LookupPopup` renders `MODES[mode].lookup` fields via `Field`; register shown as emoji + label; senses grouped with their synonyms; 🔊 plays `audioUrl` or falls back to `speechSynthesis` (`en-US`). Buttons: `Lưu` (S), `Xem đủ`/`Thu gọn` (F), "Muốn dùng được từ này" toggle (P, enabled after save), close (Esc). States: loading skeleton; fallback badge "Bản dịch cơ bản" when `source === "fallback"`; error text for `no-key` linking to options. All text via JSX (no raw HTML).
- [x] **Step 3:** Over-length selection → popup shows `Đoạn chọn quá dài (tối đa 500 ký tự)`.
- [x] **Step 4: Verify** — `pnpm build`; `pnpm look https://en.wikipedia.org/wiki/Memory shots/t9-light.png --select "establishes"` (pick a word present on the page) and a dark-themed page (e.g. `https://github.com/` in dark mode or any dark site) `shots/t9-dark.png`; open both PNGs with Read: popup readable, same styling on both (Review Focus #4). Manually: selecting inside a textarea shows nothing; selecting across two paragraphs works; `establish` in two different senses creates two cards (Review Focus #3, #5).
- [x] **Step 5: Commit** — `feat(extension): selection capture and lookup popup`.

---

### Task 10: PDF viewer

**Files:** Create `apps/extension/src/entrypoints/pdf-viewer/{index.html,main.ts}`, `src/background/pdf.ts`; modify `wxt.config.ts`, `background.ts`

**Interfaces:**
- Consumes: `mountCapture(null, document)`.
- Produces: viewer page `pdf-viewer.html?file=<encoded url>`; `installPdfRedirect(): Promise<void>`.

- [x] **Step 1:** Viewer renders the PDF with `pdfjs-dist` (canvas + text layer so text is selectable), continuous scroll, page width fit; then `mountCapture(null, document)`. Worker file bundled locally (no CDN). If PDF.js needs `'wasm-unsafe-eval'`, add it to `content_security_policy.extension_pages` with a comment.
- [x] **Step 2:** `installPdfRedirect` registers one dynamic `declarativeNetRequest` rule: `main_frame`, `regexFilter: "^(https?|file)://[^#]*\\.pdf([?#].*)?$"`, action `redirect` → `regexSubstitution: "chrome-extension://<runtime id>/pdf-viewer.html?file=\\0"`. Add `pdf-viewer.html` to `web_accessible_resources` (matches `<all_urls>`), and `host_permissions: ["<all_urls>"]` so the viewer can fetch PDF bytes cross-origin. Popup (Task 11) also offers "Mở PDF này trong English Tool" for PDFs whose URL has no `.pdf`.
- [x] **Step 3: Verify** — `pnpm build`; `pnpm look https://arxiv.org/pdf/1706.03762 shots/t10.png --select "attention"` (or any PDF URL ending in `.pdf`) → screenshot shows the PDF in our viewer with the popup. Manually: a local `file:///…/x.pdf` opens in the viewer after enabling "Allow access to file URLs".
- [x] **Step 4: Commit** — `feat(extension): bundled PDF.js viewer with selection lookup`.

---

### Task 11: Options page + toolbar popup

**Files:** Create/modify `apps/extension/src/entrypoints/options/{index.html,main.tsx,App.tsx}`, `src/entrypoints/popup/App.tsx`; extend `messages.ts` with `save-settings`, `set-gemini-key`, `list-sets`, `create-set`, `rename-set`, `delete-set`, `export`, `import`, `stats`

**Interfaces:**
- Consumes: Task 6 service/backup functions, `GEMINI_KEY_STORAGE_KEY`.
- Produces: options sections, in order: **Gemini key** (password input, Save, "Lấy key miễn phí" link to `https://aistudio.google.com/app/apikey`, 3-step guide, status line from a test lookup of `hello`); **Tra từ** (radio: "Bôi đen là hiện nghĩa" = `auto` / "Bôi đen rồi nhấn phím tắt" = `shortcut`; link to `chrome://extensions/shortcuts`); **Hiển thị** (radio Đầy đủ / Ngắn gọn); **Bộ thẻ** (list with rename/delete, create, choose "Bộ đang dùng"); **Sao lưu** (Xuất file `.json`, Nhập file `.json` with result counts). Toolbar popup: total cards / pending count, buttons "Cài đặt", "Mở PDF này trong English Tool" (when the active tab URL looks like a PDF), "Ôn tập" (disabled, tooltip "Có trong bản tiếp theo").

- [x] **Step 1:** Build both pages in Preact, mobile-safe widths, visible focus states, keyboard reachable.
- [x] **Step 2: Verify** — `pnpm build`; screenshot the options page (`pnpm look chrome-extension://<id>/options.html shots/t11.png` — the tool prints the extension id from `context.serviceWorkers()`); manually: save key → status OK; switch trigger to `shortcut` → selecting text shows only the icon; export, delete a card, import → card back.
- [x] **Step 3: Commit** — `feat(extension): options page and toolbar popup`.

---

### Task 12: Final pass

- [x] **Step 1:** Grep for forbidden patterns: `innerHTML`, `insertAdjacentHTML`, `console.log(` with key/token variables, `?key=`. None allowed.
- [x] **Step 2: Verify** — `pnpm typecheck && pnpm lint && pnpm build` exit 0; walk Review Focus #1–#5 once more on the built extension and note results in the PR/commit message.
- [x] **Step 3: Commit** — `chore: plan 1 final pass`.
