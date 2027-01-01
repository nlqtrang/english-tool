import type { ThemeSetting } from "@english-tool/core";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Sets `data-theme="light" | "dark"` on `root` (the document element, or an element inside a
 * shadow root — never the host page). For `system` it follows `prefers-color-scheme` live.
 * Returns an unsubscribe; call it before applying another theme to the same root.
 */
export function applyTheme(root: HTMLElement, theme: ThemeSetting): () => void {
  if (theme !== "system") {
    root.dataset.theme = theme;
    return () => {};
  }
  const media = window.matchMedia(DARK_QUERY);
  const sync = () => {
    root.dataset.theme = media.matches ? "dark" : "light";
  };
  sync();
  media.addEventListener("change", sync);
  return () => media.removeEventListener("change", sync);
}
