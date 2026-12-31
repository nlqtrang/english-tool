import { defineConfig } from "wxt";
import preact from "@preact/preset-vite";

export default defineConfig({
  srcDir: "src",
  vite: () => ({ plugins: [preact()] }),
  manifest: {
    name: "English Tool",
    description: "Learn English vocabulary from what you read.",
    permissions: ["storage", "alarms", "declarativeNetRequest"],
    commands: {
      "save-selection": {
        suggested_key: { default: "Alt+Shift+S" },
        description: "Save the selected text as a card",
      },
      "lookup-selection": {
        suggested_key: { default: "Alt+Shift+D" },
        description: "Look up the selected text",
      },
    },
    // `key` (fixed extension ID for OAuth) is added in Plan 2.
  },
});
