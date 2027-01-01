import { useLayoutEffect, useRef } from "preact/hooks";

const SKIP = "input, textarea, select, [contenteditable], button, a, summary";

/**
 * Space / Enter reveal the back. Unlike useShortcuts this ignores focused buttons and links,
 * so their native click is never swallowed, and it ignores key auto-repeat.
 *
 * The listener lives as long as the component and reads `enabled` from the latest render, so
 * a key pressed right after a state change (e.g. Space straight after Enter starts a session)
 * is neither lost nor handled with stale state. It is a layout effect because Preact defers
 * plain effect cleanups on unmount until after paint: an unmounted Start screen would
 * otherwise still catch that Space and restart the session. A key another handler already
 * used (defaultPrevented) is skipped, so one Enter never does two things.
 */
export function useRevealKey(onReveal: () => void, enabled: boolean): void {
  const ref = useRef({ onReveal, enabled });
  ref.current = { onReveal, enabled };
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ref.current.enabled || e.defaultPrevented) return;
      if (e.key !== " " && e.key !== "Enter") return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.target instanceof HTMLElement && e.target.closest(SKIP) !== null) return;
      e.preventDefault();
      ref.current.onReveal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
