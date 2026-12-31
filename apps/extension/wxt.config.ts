import { defineConfig } from "wxt";
import preact from "@preact/preset-vite";

export default defineConfig({
  srcDir: "src",
  vite: () => ({ plugins: [preact()] }),
  manifest: {
    name: "English Tool",
    description: "Learn English vocabulary from what you read.",
    permissions: ["storage", "alarms", "declarativeNetRequest"],
    // `key` (fixed extension ID for OAuth) is added in Plan 2.
  },
});
