import { useEffect, useRef } from "preact/hooks";

const SKIP = "input, textarea, select, [contenteditable], button, a, summary";

/**
 * Space / Enter reveal the back. Unlike useShortcuts this ignores focused buttons and links,
 * so their native click is never swallowed, and it ignores key auto-repeat.
 */
export function useRevealKey(onReveal: () => void, enabled: boolean): void {
  const ref = useRef(onReveal);
  ref.current = onReveal;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== " " && e.key !== "Enter") return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.target instanceof HTMLElement && e.target.closest(SKIP) !== null) return;
      e.preventDefault();
      ref.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
