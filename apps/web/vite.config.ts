import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// GitHub Pages serves the app under the repository path.
export default defineConfig({
  base: "/english-tool/",
  plugins: [preact()],
});
