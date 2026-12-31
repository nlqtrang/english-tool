---
paths:
  - "apps/extension/**"
---

# Extension rules (Chrome MV3, WXT)

- Do not add `permissions`, `host_permissions`, or `web_accessible_resources` without asking; justify each. `host_permissions` only for the API origins we call (Gemini, Google APIs, dictionary/translate, auth worker).
- The page DOM and selected text are hostile input. Never use `innerHTML` / `insertAdjacentHTML` / `dangerouslySetInnerHTML` with page- or API-derived strings; use `textContent` or framework rendering.
- Injected UI only via WXT `createShadowRootUi`; never inject global CSS or globals into the host page.
- Content scripts never see the Gemini key or OAuth tokens. All Gemini / Drive / OAuth calls run in the background service worker; the content script sends only the lookup text in a typed message.
- Background message handlers: check `sender.id === browser.runtime.id`, validate the payload shape, and never fetch or open a URL taken from a message.
- On startup call `browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })` so content scripts cannot read stored keys/tokens.
- No `eval`, `new Function`, or remotely hosted code. Do not loosen the `extension_pages` CSP; add `'wasm-unsafe-eval'` only if PDF.js needs it, with a comment explaining why.
- MV3 service worker is ephemeral: no module-level state; persist to storage; use `chrome.alarms`, not `setInterval`.
- OAuth: `launchWebAuthFlow` with PKCE + `state`. The extension ID is pinned via the manifest `key` because the redirect URI depends on it — never remove it.
- Configure the manifest in `wxt.config.ts`; never edit generated output in `.output/` or `.wxt/`.
