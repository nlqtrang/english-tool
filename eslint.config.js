import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.output/**", "**/.wxt/**", "**/dist/**", "shots/**", ".superpowers/**", "**/.wrangler/**", "**/worker-configuration.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { console: "readonly" } },
    rules: {
      "no-restricted-properties": [
        "error",
        { property: "innerHTML", message: "Use textContent or JSX rendering." },
        { property: "outerHTML", message: "Use textContent or JSX rendering." },
        { property: "insertAdjacentHTML", message: "Use DOM APIs or JSX rendering." },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
);
