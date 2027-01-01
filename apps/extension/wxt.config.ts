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
  vite: () => ({ plugins: [preact()] }),
  hooks: {
    "build:publicAssets": (_wxt, files) => {
      files.push(...pdfjsAssets());
    },
  },
  manifest: {
    name: "English Tool",
    description: "Learn English vocabulary from what you read.",
    // unlimitedStorage: cards live in storage.local, whose default 10 MB cap is ~1,500–2,000
    // Gemini cards (owner approved).
    permissions: ["storage", "unlimitedStorage", "alarms", "declarativeNetRequest"],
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
    // `key` (fixed extension ID for OAuth) is added in Plan 2.
  },
});
