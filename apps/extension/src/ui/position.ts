export interface Viewport {
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Either `top` or `bottom` is set (`bottom` when placed above, so the popup grows upward from the selection). */
export interface Placement {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  /** The popup scrolls internally when its content is taller than this. */
  maxHeight: number;
}

/** Gap between the selection and the popup, and minimum distance from the viewport edge. */
export const GAP = 8;
export const DEFAULT_WIDTH = 380;
/** Used only to decide whether the popup fits below/above when the user has not resized it. */
export const ESTIMATED_HEIGHT = { full: 360, compact: 200 } as const;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

/**
 * Where to put the popup for a selection at `anchor` (viewport coordinates, for `position: fixed`).
 * Prefers directly below; then above; then to the right or left; if nothing fits, the larger of
 * below/above and the popup scrolls.
 */
export function placePopup(anchor: DOMRect, size: Size, viewport: Viewport): Placement {
  const width = Math.min(size.width, viewport.width - 2 * GAP);
  const leftUnder = clamp(anchor.left, GAP, viewport.width - width - GAP);
  const below = viewport.height - anchor.bottom - 2 * GAP;
  const above = anchor.top - 2 * GAP;
  const putBelow = (): Placement => ({ top: anchor.bottom + GAP, left: leftUnder, width, maxHeight: below });
  const putAbove = (): Placement => ({ bottom: viewport.height - anchor.top + GAP, left: leftUnder, width, maxHeight: above });

  if (below >= size.height) return putBelow();
  if (above >= size.height) return putAbove();

  const height = Math.min(size.height, viewport.height - 2 * GAP);
  const top = clamp(anchor.top, GAP, viewport.height - height - GAP);
  const side = (left: number): Placement => ({ top, left, width, maxHeight: viewport.height - top - GAP });
  if (viewport.width - anchor.right - 2 * GAP >= width) return side(anchor.right + GAP);
  if (anchor.left - 2 * GAP >= width) return side(anchor.left - GAP - width);

  return below >= above ? putBelow() : putAbove();
}

/** The 24 px icon button sits just after the end of the selection, clamped to the viewport. */
export function placeIcon(anchor: DOMRect, viewport: Viewport): { top: number; left: number } {
  const size = 24;
  return {
    top: clamp(anchor.top - size - 4, GAP, viewport.height - size - GAP),
    left: clamp(anchor.right + 4, GAP, viewport.width - size - GAP),
  };
}
