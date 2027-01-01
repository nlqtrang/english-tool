import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig } from "wxt";
import preact from "@preact/preset-vite";

const pdfjsDir = dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));

/**
 * PDF.js data files, bundled locally (no CDN): standard fonts for PDFs that don't embed
 * theirs, CMaps for CJK text, ICC profiles, and the image-decoder wasm (with JS fallbacks).
 * QuickJS (PDF scripting) is left out — the viewer never runs scripts embedded in a PDF.
 */
function pdfjsAssets(): { absoluteSrc: string; relativeDest: string }[] {
  return ["standard_fonts", "cmaps", "iccs", "wasm"].flatMap((dir) =>
    readdirSync(join(pdfjsDir, dir))
      .filter((f) => !f.startsWith("quickjs"))
      .map((f) => ({ absoluteSrc: join(pdfjsDir, dir, f), relativeDest: `pdfjs/${dir}/${f}` })),
  );
}

export default defineConfig({
  srcDir: "src",
  zip: { artifactTemplate: "english-tool-{{version}}-chrome.zip" },
  vite: () => ({ plugins: [preact()] }),
  hooks: {
    "build:publicAssets": (_wxt, files) => {
      files.push(...pdfjsAssets());
    },
  },
  manifest: {
    name: "English Tool",
    description: "Learn English vocabulary from what you read.",
    // Public key that pins the extension ID (onpegbhkijholciembdfpkpokmmbhanf). Google sign-in
    // redirects to https://<extension-id>.chromiumapp.org/, which is registered with Google and
    // allowlisted by the auth Worker, so this must never be removed or changed. Not a secret.
    key: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvbmyqaBC4mr1hL63l+4HcJ+YfKhqZeC4jdSNysHI75/XTRe9QpwuVZjQ1CmBPar+w+CepY1eKb9fmlFvjNpL6zmtbDvqinLbpqmZBzRrrxyxx56CAN0ypgiali4b8Ti+neIWgo4KXb+RdW8nZ56fej8Rbroc8pW9PThoUgGdvaR5HDeOMuRlUJ6QRUR4Dnez8XOnVhTaUAw42XxKxDzoDnBORGmkcrb00NXAzugVPoJ45/hzwNszX7Aca8YMifgGSOPb8PhD4NLk9pINEzZK/Mk4PA1TU6kzluduQEQ3F9hKqcWUtchyXK3GL6AOW/GOHgJ3v0hNruZcglW3E65SVQIDAQAB",
    // unlimitedStorage: cards live in storage.local, whose default 10 MB cap is ~1,500–2,000
    // Gemini cards (owner approved). identity: Google sign-in via launchWebAuthFlow (approved
    // with Plan 2). Drive, token revoke and the auth Worker are covered by host_permissions.
    permissions: ["storage", "unlimitedStorage", "alarms", "declarativeNetRequest", "identity"],
    // The PDF viewer (an extension page) fetches PDF bytes from any site the user opens.
    host_permissions: ["<all_urls>"],
    // PDF navigations are redirected to our viewer by a declarativeNetRequest rule;
    // a redirect target must be web-accessible.
    web_accessible_resources: [{ resources: ["pdf-viewer.html"], matches: ["<all_urls>"] }],
    commands: {
      "save-selection": {
        suggested_key: { default: "Alt+Shift+S" },
        description: "Save the selected text as a card",
      },
      "lookup-selection": {
        suggested_key: { default: "Alt+Shift+L" },
        description: "Look up the selected text",
      },
    },
  },
});
