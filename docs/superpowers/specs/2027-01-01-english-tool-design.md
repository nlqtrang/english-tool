# English Tool — Design (v1 & v2 direction)

Date: 2027-01-01 · Repo: https://github.com/nlqtrang/english-tool

## 1. Purpose

A browser extension plus a review web app for learning **English vocabulary from what the user actually reads, listens to and writes every day** on the web and in PDFs. Instead of studying ready-made lists, the user selects a word/phrase/sentence met in real context → sees the Vietnamese meaning, the English definition, and synonyms **labelled by register** (usable in speech vs. only in writing/academic texts) → saves it as a flashcard → reviews with spaced repetition, including on a phone.

Primary user: the repo owner. Shared with **a few acquaintances**, fully **free** for both the maker and the users.

## 2. Goals / Non-goals / Anti-goals

**Goals (v1)**
- Select a word, phrase or sentence on a web page **or in a PDF** → look up & save, with **keyboard shortcuts**.
- Each entry has: Vietnamese meaning, English definition, IPA + pronunciation audio, part of speech, source sentence + source, in-context meaning, synonyms grouped by sense (each synonym has Vietnamese meaning + English definition + register label), extra examples.
- Review web app (desktop and phone), synced through **each user's own Google Drive**.
- Every card action has a keyboard shortcut.

**Non-goals for v1** (v2): YouTube subtitles (Listening), underlining learned words while writing (Writing), store publishing.

**Anti-goals** (counts as failure even if it works)
- Users have to pay, or the owner has to pay. (A free-tier Cloudflare Worker to keep the web app signed in is **accepted** — see 5.6.)
- Other people's data lives on the owner's Drive or server.
- Saving is slow or multi-step (the save shortcut must never ask anything).
- Complicated setup for users (beyond Google sign-in and — optionally — pasting a Gemini key).
- Data loss.

## 3. Constraints

- **Entirely free.** Web app hosted on **GitHub Pages**. Extension distributed as a **zip on GitHub Releases** + README "Load unpacked" guide (no Chrome Web Store).
- Target browser for v1: **Chrome** (Edge if it costs nothing extra; Firefox later).
- No owned backend (except the auth Worker in 5.6): extension and web app call Google Drive API and Gemini API directly from the browser.
- Each user's data lives in **their own Drive `appDataFolder`** (scope `drive.appdata`, non-sensitive). Extension and web app use **the same Google Cloud project** (appDataFolder is scoped per project).
- The extension has a **fixed ID** (`key` in the manifest) so OAuth works for zip installs.
- OAuth consent screen: **Production is required** (Testing mode makes refresh tokens expire after 7 days, which would sign friends out weekly). The only scope is the non-sensitive `drive.appdata`.

## 4. Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| A. Plain JS, no build step | Simple, but messy with many screens, no types, hard to go cross-browser | Rejected |
| B. Extension only (TS + WXT + Preact) | Balanced, but no review on phone | Rejected |
| **C. Extension for capture + separate review web app (GitHub Pages), both synced via Drive** | Two products and Drive sync needed in v1; in return, phone review | **Chosen by owner** |

Lookup data source:

| Approach | Outcome |
|---|---|
| **Gemini API (each user's own free key)** — one call returns Vietnamese meaning, English definition, synonyms, register, paraphrases | **Primary** (owner agreed) |
| Unofficial Google Translate endpoint + free dictionary (e.g. dictionaryapi.dev) | **Fallback** when no key or quota exhausted |
| Official Google Cloud Translation | Rejected — requires a billing card |
| Chrome built-in AI (Gemini Nano) | Rejected — many machines can't run it |

Card store: **one shared pool + automatic tags + user-created "sets"** (owner chose option 3). Rejected: pool only (no grouping by purpose), Anki-style decks (slows the save shortcut; a card belongs to only one deck).

## 5. Decisions

### 5.1 Lookup (extension)
- **How lookup is triggered is a Settings option:** (a) show the meaning immediately on selection, or (b) selection only shows a small icon next to it; lookup happens on the lookup shortcut or a click on the icon. Display mode (5.3) is also in Settings.
- **The save shortcut** always saves immediately ("Saved ✓" toast) without waiting for a lookup; if no data yet, the card is created first and meaning/synonyms are filled in the background (same mechanism as quota-exhausted/offline).
- The popup lives in a Shadow DOM. Selecting in a PDF → the extension opens PDFs in its **own PDF.js viewer** instead of Chrome's default viewer, then selection works as usual.
- Units saved: **word** (stored by lemma + the form met, e.g. `establish` / `establishes`), **phrase**, or **sentence**. For phrases/sentences, the synonym section is **alternative ways to say it**, also register-labelled.
- **Register labels** for the headword and every synonym: 🗣 Common (fine in speech) · 📝 Formal / less common · 🎓 Academic (papers, Writing).
- **In-context meaning:** Gemini uses the source sentence to pick the right sense; synonyms are grouped by sense.
- **Card identity = lemma + sense** (for phrases/sentences: normalized text + sense). On meeting it again:
  - **Same sense, different sentence** → append the sentence (with source, date) to the existing card's context list; review shows the most recent one.
  - **Different sense** → new card with its own schedule.
  - Lookup cache keyed by (lemma + context sentence), not lemma alone, so the wrong sense is never reused.
- **Looking up an entry that is already in the store (same sense) = forgotten:** automatically rate that card "Again" (English→Vietnamese direction). *Claude's call:* at most once per card per day, and skip cards that have never been reviewed.
- The popup has 2 modes (see 5.3). Mode only controls what is **shown**; data is always saved in full. Compact mode has a "Show all" button.
- Cache: already-looked-up entries never call Gemini again. With no key / quota exhausted: use the fallback (Vietnamese meaning + English definition + IPA), register = "unclassified", filled in later when quota is available.
- Saving via shortcut → goes into the **active set** (if one is selected), no questions asked.

### 5.2 Example card data (`establish`)
- establish /ɪˈstæb.lɪʃ/ (verb) 📝 — form met: establishes
- 🇻🇳 thành lập, thiết lập; xác lập (sự thật)
- 🇬🇧 to start or create an organization, system or rule that is meant to last a long time
- Source sentence: "The study establishes a clear link between sleep and memory." — source URL + date
- In-context meaning: xác lập, chứng minh
- Synonyms, sense "found/set up": 🗣 set up, 🗣 start, 📝 found, 🎓 institute
- Synonyms, sense "prove": 🗣 show, 🗣 prove, 📝 demonstrate, 🎓 ascertain
- Extra examples (register-labelled)

### 5.3 Display modes (more modes may be added later — design a mode as config: "which fields show on which side")

| | Lookup (popup) | Card – English→Vietnamese | Card – Vietnamese→English |
|---|---|---|---|
| **Mode 1 – Full** | All data | Front: word + part of speech + IPA 🔊. Back: all data | Front: **in-context** Vietnamese meaning + part of speech (in Vietnamese), no examples. Back: word + POS + IPA 🔊 + all data |
| **Mode 2 – Compact** | Vietnamese meaning only (+ Save, Show all) | Front: same. Back: in-context Vietnamese meaning + source sentence | Front: same. Back: word + POS + IPA 🔊 + source sentence |

The back always has 4 rating buttons: Again / Hard / Good / Easy (UI: Quên / Khó / Nhớ / Dễ).

### 5.4 Review (web)
- Spaced repetition. By default each card is reviewed **English→Vietnamese** only.
- Per-card toggle **"I want to use this word"** (set when saving or later) → adds the **Vietnamese→English** direction with **its own schedule**. (Rationale: you get better at the direction you practise — receptive vs. productive learning.)
- **Flip-direction** button for a whole session (swaps word and meaning only, keeps the mode).
- Choose what to review: all due cards, one set, or a filter on automatic tags.
- **The web app has full CRUD**, including **adding entries** (input for word/phrase/sentence + optional context sentence → Gemini lookup like the extension), editing cards (e.g. fixing a wrong Gemini answer), deleting cards, creating/renaming/deleting sets, adding/removing cards from sets, toggling "I want to use this word". The extension has these actions too. Because both sides can edit, sync must merge per card and record deletions (tombstones).

### 5.5 Store & sets
- One shared pool. Automatic tags: source (domain/PDF), register, type (word/phrase/sentence), date saved.
- A "set" = a user-defined tag; a card can belong to many sets; each card still has one schedule (per direction).
- An "active set" that the save shortcut saves into.

### 5.6 Storage & sync
- Working copy stored in the browser (extension and web app each keep one) → fast, works offline.
- **Source of truth in the user's Google Drive `appDataFolder`**; pushed automatically after each change, pulled when opened on another machine.
- Manual **`.json` export/import** backup.
- Sign-in: one "Sign in with Google" button in both the extension and the web app.
- **Keeping the web app signed in (including on phones):** a **Cloudflare Worker (free tier)** exchanges the auth code for a refresh token (holds the client secret), so the web app doesn't need a fresh sign-in each session. Chosen by owner. The extension signs in with `chrome.identity.launchWebAuthFlow` (PKCE), which also works in Edge; whether it also uses the Worker for refresh tokens is decided in the sync plan.
- Settings (display mode, lookup trigger, active set, Gemini key, …) sync via Drive. *Claude's call:* the Gemini key syncs too so it's entered only once (appDataFolder is readable only by this app).
- Gemini key: optional; a 3-step guide page with a button that opens the key page directly.

### 5.7 Keyboard shortcuts
Every action has a shortcut: save selection, full/compact, flip card, the 4 ratings, flip direction, toggle "I want to use this word", switch mode, choose active set, etc. Browser-wide shortcuts use `chrome.commands` (Chrome suggests at most 4; users can rebind at `chrome://extensions/shortcuts`); shortcuts inside the popup/review page are handled by the app.

### 5.8 Distribution
- Web: GitHub Pages, auto-deployed on push to `main` (GitHub Actions).
- Auth Worker: Cloudflare Workers free tier, deployed from the same repo (`apps/auth-worker`).
- Extension: GitHub Actions builds a zip and attaches it to a GitHub Release on tag; README has a step-by-step install guide (with screenshots) + how to get a Gemini key + privacy note (Gemini's free tier may use submitted content to improve models).

## 6. Technology (Claude's calls; owner may change)
- TypeScript monorepo (pnpm workspaces): `packages/core` (card types, scheduling, Drive sync, Gemini client + fallback, mode logic), `apps/extension` (WXT), `apps/web` (Vite + Preact), `apps/auth-worker` (Cloudflare Worker).
- Scheduling: FSRS (`ts-fsrs`), maps directly to the 4 rating buttons.
- Pronunciation: dictionary audio when available, otherwise the Web Speech API.
- Gemini model: Flash-Lite (highest free quota, enough for lookups); responses requested as JSON against a schema.
- **No automated tests** (owner's decision). Verification = typecheck + lint + build + looking at the running app.
- **Playwright** (dev-only, owner approved) to load the built extension / web app in bundled Chromium and take screenshots for visual checks — a viewing tool, not a test suite.
- Implementation was split into 4 plans: (1) foundation + core + extension capture, (2) review web app + Drive sync + auth Worker, (3) features and refactor, (4) distribution (CI and deploys, GitHub Releases, update check, `too-new` sync guard, privacy page, CSP, README). See `docs/superpowers/plans/` and the matching specs.

## 7. Left to the builder
- Drive file layout (one file or many), merge rules when two devices edit (suggested: per card, last write wins; tombstones for deletes; review logs merged as a union).
- How to intercept/redirect PDFs to the bundled viewer (including local PDFs — needs file URL access).
- The concrete default shortcut set.
- Gemini prompt and JSON schema; error/quota handling.
- Detailed UI of the popup, review page, settings page, set management.

## 8. v2 (direction)
- YouTube subtitles: click a word in subtitles → pause video, popup, save with the subtitle line + timestamp.
- Writing: lightly underline saved words when the user uses them correctly in a text field.
- Mode 3: cloze sentence (gap-fill).
- Official Edge/Firefox support; consider store publishing.
