import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { DEFAULT_SETTINGS, MAX_SELECTION, type Settings } from "@english-tool/core";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { isErrorResponse, send, type CommandMessage, type PopupSize } from "../messages";
import { LookupPopup, px, SAVED_TOAST, TOO_LONG_MESSAGE } from "../ui/LookupPopup";
import { placeIcon } from "../ui/position";
import { readSelection, toCapture, UI_HOST_TAG, type CaptureSource, type SelectionInfo } from "./selection";
import { createStore, type CaptureStore } from "./store";
// Inlined as a string and injected into our shadow root, so no CSS file has to be
// exposed through web_accessible_resources.
import css from "../ui/styles.css?inline";

function useStore<T>(subscribe: (fn: () => void) => () => void, get: () => T): T {
  const [value, setValue] = useState(get);
  useEffect(() => {
    const unsubscribe = subscribe(() => setValue(get));
    // Effects run after paint: catch up on any change made between render and subscribe
    // (e.g. a popup opened right after the UI was re-mounted following a <body> swap).
    setValue(get);
    return unsubscribe;
  }, [subscribe, get]);
  return value;
}

function iconStyle(info: SelectionInfo) {
  const { top, left } = placeIcon(info.rect, { width: window.innerWidth, height: window.innerHeight });
  return { top: px(top), left: px(left) };
}

function CaptureRoot({ store, source }: { store: CaptureStore; source: () => CaptureSource }) {
  const ui = useStore(store.subscribe, store.get);
  const toast = useStore(store.toast.subscribe, store.toast.get);
  const close = () => store.set({ kind: "idle" });
  return (
    <div class="et-root">
      {ui.kind === "icon" ? (
        <button
          type="button"
          class="et-trigger"
          aria-label="Tra từ (Alt+Shift+L)"
          title="Tra từ (Alt+Shift+L)"
          style={iconStyle(ui.info)}
          onClick={() => void openPopup(store, ui.info)}
        >
          Aa
        </button>
      ) : null}
      {ui.kind === "popup" ? (
        <LookupPopup
          key={ui.id}
          info={ui.info}
          savedSize={ui.size}
          source={source}
          mode={ui.mode}
          tooLong={ui.tooLong}
          onClose={close}
          onResult={(result) => {
            store.lastResult = { text: ui.info.text, result };
          }}
          onToast={store.toast.show}
        />
      ) : null}
      {toast ? (
        <div class="et-toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

async function getSettings(): Promise<Settings> {
  const res = await send({ type: "get-settings" }).catch(() => null);
  return res && !isErrorResponse(res) ? res : DEFAULT_SETTINGS;
}

async function getPopupSize(): Promise<PopupSize | null> {
  const res = await send({ type: "get-popup-size" }).catch(() => null);
  return res && !isErrorResponse(res) ? res : null;
}

let popupSeq = 0;

async function openPopup(store: CaptureStore, info: SelectionInfo): Promise<void> {
  const [{ displayMode }, size] = await Promise.all([getSettings(), getPopupSize()]);
  store.lastResult = null;
  popupSeq += 1;
  store.set({ kind: "popup", id: popupSeq, info, mode: displayMode, tooLong: info.text.length > MAX_SELECTION, size });
}

/** Saves the current selection right away; never waits for a lookup. */
async function saveNow(store: CaptureStore, doc: Document, source: () => CaptureSource): Promise<void> {
  const state = store.get();
  const info = readSelection(doc) ?? (state.kind === "popup" ? state.info : null);
  if (!info) return;
  if (info.text.length > MAX_SELECTION) {
    store.toast.show(TOO_LONG_MESSAGE);
    return;
  }
  const cached = store.lastResult?.text === info.text ? store.lastResult.result : null;
  const res = await send({ type: "save", capture: toCapture(info, source(), Date.now()), result: cached }).catch(() => null);
  store.toast.show(!res || isErrorResponse(res) ? "Lưu thất bại" : res.created ? SAVED_TOAST : "Đã thêm câu ✓");
}

function isInsideUi(e: Event): boolean {
  return e.composedPath().some((n) => n instanceof Element && n.localName === UI_HOST_TAG);
}

/**
 * Wires selection listeners and the lookup UI into `doc`. With a content-script `ctx`
 * the UI lives in a WXT shadow root; with `null` (our own PDF viewer page) it renders
 * into a plain shadow-root container that uses the same stylesheet. `source` overrides what a
 * save records as its origin (the viewer passes the PDF's URL and name).
 */
export async function mountCapture(
  ctx: ContentScriptContext | null,
  doc: Document,
  source: () => CaptureSource = () => ({ url: doc.location.href, title: doc.title }),
): Promise<void> {
  const store = createStore();
  // Re-attaches the UI when the page swapped out <body> (Turbo/SPA navigations) and took our host with it.
  let ensureMounted = () => {};

  if (ctx) {
    const ui = await createShadowRootUi(ctx, {
      name: UI_HOST_TAG,
      position: "inline",
      anchor: "body",
      append: "last",
      isolateEvents: true,
      css,
      onMount: (container) => {
        render(<CaptureRoot store={store} source={source} />, container);
        return container;
      },
      onRemove: (container) => {
        store.set({ kind: "idle" });
        if (container) render(null, container);
      },
    });
    ui.mount();
    ensureMounted = () => {
      if (ui.shadowHost.isConnected) return;
      ui.remove();
      ui.mount();
    };
  } else {
    const host = doc.createElement(UI_HOST_TAG);
    const shadow = host.attachShadow({ mode: "open" });
    const style = doc.createElement("style");
    style.textContent = css;
    const container = doc.createElement("div");
    shadow.append(style, container);
    doc.body.append(host);
    render(<CaptureRoot store={store} source={source} />, container);
  }

  // Listeners registered through ctx are removed automatically when the extension reloads.
  const on = <K extends keyof DocumentEventMap>(type: K, fn: (e: DocumentEventMap[K]) => void) => {
    if (ctx) ctx.addEventListener(doc, type, fn);
    else doc.addEventListener(type, fn);
  };

  on("mousedown", (e) => {
    if (!isInsideUi(e) && store.get().kind !== "idle") store.set({ kind: "idle" });
  });

  on("mouseup", (e) => {
    if (isInsideUi(e)) return;
    // Let the browser finish updating the selection first.
    setTimeout(() => {
      const info = readSelection(doc);
      if (!info) return;
      ensureMounted();
      void getSettings().then((s) => {
        if (s.lookupTrigger === "auto") void openPopup(store, info);
        else store.set({ kind: "icon", info });
      });
    }, 0);
  });

  browser.runtime.onMessage.addListener((msg: CommandMessage) => {
    if (ctx?.isInvalid || msg?.type !== "command") return;
    ensureMounted();
    if (msg.name === "save-selection") void saveNow(store, doc, source);
    if (msg.name === "lookup-selection") {
      const info = readSelection(doc);
      if (info) void openPopup(store, info);
    }
  });
}
