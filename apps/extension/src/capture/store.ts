import type { DisplayMode, LookupResult } from "@english-tool/core";
import type { PopupSize } from "../messages";
import type { SelectionInfo } from "./selection";

export type UiState =
  | { kind: "idle" }
  | { kind: "icon"; info: SelectionInfo }
  | {
      kind: "popup";
      /** New id per opening, so a new selection gets a fresh popup (default position, no drag offset). */
      id: number;
      info: SelectionInfo;
      mode: DisplayMode;
      tooLong: boolean;
      /** Last size the user resized the popup to, or null for the default size. */
      size: PopupSize | null;
    };

/** Tiny observable store shared by the capture controller and the Preact UI. */
export interface CaptureStore {
  get(): UiState;
  set(next: UiState): void;
  subscribe(fn: () => void): () => void;
  toast: { get(): string | null; show(msg: string): void; subscribe(fn: () => void): () => void };
  /** Latest lookup result shown in the popup, reused by the save shortcut. */
  lastResult: { text: string; result: LookupResult } | null;
}

function observable<T>(initial: T) {
  let value = initial;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (v: T) => {
      value = v;
      subs.forEach((fn) => fn());
    },
    subscribe: (fn: () => void) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

export function createStore(): CaptureStore {
  const ui = observable<UiState>({ kind: "idle" });
  const toast = observable<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    get: ui.get,
    set: ui.set,
    subscribe: ui.subscribe,
    toast: {
      get: toast.get,
      subscribe: toast.subscribe,
      show(msg) {
        toast.set(msg);
        clearTimeout(timer);
        timer = setTimeout(() => toast.set(null), 1500);
      },
    },
    lastResult: null,
  };
}
