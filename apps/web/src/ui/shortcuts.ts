import { useEffect, useRef } from "preact/hooks";

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.closest("input, textarea, select, [contenteditable]") !== null;
}

/** Navigation keys that may auto-repeat while held (moving a selection). */
export const REPEATABLE_NAV_KEYS: readonly string[] = ["j", "J", "k", "K"];

/**
 * Keys are KeyboardEvent.key values; the handler gets the event (for extra checks such as
 * Shift). Ignores typing targets and Ctrl/Meta/Alt combos. A held key fires once, except the
 * keys listed in `repeatable`.
 */
export function useShortcuts(
  map: Record<string, (e: KeyboardEvent) => void>,
  enabled = true,
  repeatable: readonly string[] = [],
): void {
  const ref = useRef(map);
  ref.current = map;
  const repeatRef = useRef(repeatable);
  repeatRef.current = repeatable;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      const fn = ref.current[e.key];
      if (!fn) return;
      e.preventDefault();
      if (e.repeat && !repeatRef.current.includes(e.key)) return;
      fn(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
