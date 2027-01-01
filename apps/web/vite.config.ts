import { defineConfig, type Plugin } from "vite";
import preact from "@preact/preset-vite";

// connect-src origins the web app fetches directly (core lookup, sync and auth code).
const CONNECT_ORIGINS = [
  "https://www.googleapis.com", // Drive appData sync (core sync/drive.ts)
  "https://oauth2.googleapis.com", // refresh-token revoke on sign-out (core auth/client.ts)
  "https://generativelanguage.googleapis.com", // Gemini lookup (core lookup/gemini.ts)
  "https://translate.googleapis.com", // fallback translation (core lookup/fallback.ts)
  "https://api.dictionaryapi.dev", // fallback dictionary (core lookup/fallback.ts)
  "https://english-tool-auth.quynhtrang.workers.dev", // auth Worker: code exchange and token refresh
];

// media-src origins for pronunciation audio played with `new Audio` (apps/web/src/ui/Field.tsx).
const MEDIA_ORIGINS = [
  "https://api.dictionaryapi.dev", // audio URLs returned by the free dictionary
  "https://upload.wikimedia.org", // the dictionary's audio URLs redirect here (Wikimedia Commons recordings)
];

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "img-src 'self' data:",
  `connect-src 'self' ${CONNECT_ORIGINS.join(" ")}`,
  `media-src 'self' ${MEDIA_ORIGINS.join(" ")}`,
].join("; ");

/** GitHub Pages cannot set headers, so the production build carries its CSP in a meta tag. */
function cspMeta(): Plugin {
  return {
    name: "english-tool-csp-meta",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
        injectTo: "head-prepend",
      },
    ],
  };
}

// GitHub Pages serves the app under the repository path.
export default defineConfig({
  base: "/english-tool/",
  plugins: [preact(), cspMeta()],
});
