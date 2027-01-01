# English Tool

English Tool helps you learn English vocabulary from what you actually read. In Chrome, select a word or phrase on any page (or in a PDF) to see its meaning, save it as a flashcard, and later review the cards with spaced repetition in a web app that works on your phone too. Your cards sync through your own Google Drive.

![Looking up a word on a web page](docs/images/lookup-popup.png)

Note: the screenshots show the Vietnamese interface.

- Extension: a Chrome (and Edge) extension you install from a zip file, see below.
- Web app for reviewing cards: <https://nlqtrang.github.io/english-tool/>

## Install (Chrome)

The extension is not on the Chrome Web Store, so you install it by hand ("Load unpacked"). It takes about two minutes.

1. Open the [latest release](https://github.com/nlqtrang/english-tool/releases/latest) and download `english-tool-X.Y.Z-chrome.zip` (X.Y.Z is the version number).
2. Extract the zip into a folder you will keep, for example `Documents\english-tool`. Chrome reads the extension from this folder every time it starts, so do not delete or move it.
3. Open `chrome://extensions` in Chrome and turn on **Developer mode** (top right).

   ![Turn on Developer mode](docs/images/install-developer-mode.png)

4. Click **Load unpacked** and choose the folder from step 2 (the one that contains `manifest.json`).

   ![Click Load unpacked](docs/images/install-load-unpacked.png)

5. Optional: click the puzzle icon in the Chrome toolbar and pin English Tool.

Edge works the same way: open `edge://extensions`, turn on Developer mode, and use Load unpacked.

![The extension popup](docs/images/popup.png)

## Update safely

When a newer version is released, the extension shows a "New version available" notice in its popup and Options page and a badge on the toolbar icon (it checks GitHub about once a day).

1. Download the new zip from the [latest release](https://github.com/nlqtrang/english-tool/releases/latest).
2. Extract it over the same folder you installed from, replacing the files.
3. Open `chrome://extensions` and click the **Reload** icon on English Tool.

**Never click Remove on the extension to update it.** Removing it deletes the cards stored in the browser, including any not yet synced to Drive.

## Sign in with Google

Open the extension's Options page (from the popup, click the settings button) and click **Sign in**. Signing in syncs your cards between the extension and the web app through a hidden folder in your own Google Drive. The app can only see its own folder, not your other Drive files.

You can use the extension without signing in; cards then stay only in this browser.

## Gemini key (optional)

Without a key, lookups use Google Translate and a free dictionary, which give basic meanings. With your own free Gemini API key you get meanings that fit the sentence, synonyms and examples.

1. Open Options, find the **Gemini key** section, and follow its three steps (it links to Google AI Studio, where you create a key for free).
2. Paste the key and click Save.

The key is yours. It is stored in your browser and synced to your own Drive, and it is only sent to Google to make lookups.

![Options: Gemini key](docs/images/options-gemini.png)

## Web app

Open <https://nlqtrang.github.io/english-tool/>, sign in with the same Google account, and review your cards. It works on a phone: open the link in your phone browser, sign in, and optionally add it to your home screen.

![Review on a phone](docs/images/web-review-phone.png)

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt+Shift+L` | Look up the selected text |
| `Alt+Shift+S` | Save the selected text as a card |
| In the lookup popup: `S`, `F`, `P`, `Esc` | Save, full/compact view, "I want to use this word", close |

To change the browser-wide shortcuts, open `chrome://extensions/shortcuts`. Options also lists the current shortcuts.

## Privacy

Your cards and settings live in your browser and in your own Google Drive; the owner runs no server that holds your data, and there are no analytics or ads. Text you look up is sent to Google (Gemini with your key, or Google Translate) and dictionaryapi.dev. Gemini's free tier may use submitted content to improve Google's models. Details and how to delete your data: <https://nlqtrang.github.io/english-tool/privacy.html>.

## Development

Requirements: Node 22.12 or newer and pnpm.

```sh
pnpm install
pnpm -r typecheck
pnpm lint
pnpm -r build
```

Packages: `packages/core` (shared logic), `apps/extension` (WXT), `apps/web` (Vite + Preact), `apps/auth-worker` (Cloudflare Worker that only exchanges and refreshes Google sign-in tokens).

Run the parts:

```sh
pnpm --filter @english-tool/extension dev      # extension with hot reload
pnpm --filter @english-tool/web dev            # web app at http://localhost:5173/english-tool/
pnpm --filter @english-tool/auth-worker dev    # auth Worker at http://localhost:8787
```

Dev builds of the web app use the local Worker. To run it:

1. Copy `apps/auth-worker/.dev.vars.example` to `apps/auth-worker/.dev.vars` (gitignored) and put your Google OAuth client secret in it. The example also adds the `localhost` origins, which the production config in `wrangler.jsonc` deliberately does not allow.
2. Run `wrangler dev` (the Worker `dev` script above does this).

To look at the built apps with Playwright: `pnpm look <url> <out.png> [--select "<text>"] [--mobile] [--width <px>] [--dark] [--wait <ms>]` (it loads the built extension). The project has no automated tests; see `CLAUDE.md`.

CI runs typecheck, lint and build on every pull request and push to `main`. Pushes to `main` deploy the web app to GitHub Pages and, when the Worker or core changed, the Worker to Cloudflare.

## Releasing

From a clean, up-to-date `main` branch:

```sh
pnpm release X.Y.Z --dry-run   # checks everything and prints what it would do
pnpm release X.Y.Z             # bumps the extension version, commits, tags vX.Y.Z and pushes
```

The release workflow then builds the zip and attaches `english-tool-X.Y.Z-chrome.zip` to a GitHub Release. Only the extension is versioned. Since v1.0.0, any change to the shape of synced or backed-up data must bump the sync/backup file version and keep reading older versions (see `CLAUDE.md`).

The design documents are in `docs/superpowers/specs/`.
