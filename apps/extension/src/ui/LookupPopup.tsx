import { useEffect, useRef, useState } from "preact/hooks";
import type { CSSProperties, JSX } from "preact";
import { MAX_SELECTION, MODES, type DisplayMode, type FieldId, type LookupResult } from "@english-tool/core";
import { IconClose, sharedStrings, useT } from "@english-tool/ui";
import { toCapture, type CaptureSource, type SelectionInfo } from "../capture/selection";
import { isErrorResponse, send, type CardSummary, type ErrorResponse, type PopupSize } from "../messages";
import { Field } from "./fields";
import { DEFAULT_WIDTH, ESTIMATED_HEIGHT, GAP, placePopup, type Size } from "./position";
import { popupStrings, type PopupKey } from "./strings";

const SAVE_SIZE_DELAY_MS = 500;
const HEADER_FIELDS: ReadonlySet<FieldId> = new Set(["headword", "partOfSpeech", "ipa", "register"]);

type LookupState =
  | { status: "loading" }
  | { status: "done"; result: LookupResult }
  | { status: "error"; error: ErrorResponse["error"] };

/**
 * existing: a card with this identity exists but not with this sentence — Save adds the sentence.
 * saved: nothing left to save here; `label` says why (new card, sentence added, already there).
 */
type SaveState =
  | { status: "idle" | "saving" | "failed" }
  | { status: "existing"; card: CardSummary }
  | { status: "saved"; card: CardSummary; label: PopupKey };

const ERROR_KEY: Record<ErrorResponse["error"], PopupKey> = {
  offline: "error.offline",
  quota: "error.quota",
  "no-key": "error.no-key",
  "invalid-key": "error.invalid-key",
  "bad-response": "error.bad-response",
  "invalid-request": "error.invalid-request",
  "invalid-file": "error.invalid-file",
  "file-too-new": "error.file-too-new",
  internal: "error.internal",
};

export interface LookupPopupProps {
  info: SelectionInfo;
  mode: DisplayMode;
  tooLong: boolean;
  /** Size from the user's last resize; null → default width and content height. */
  savedSize: PopupSize | null;
  /** Source recorded with a save (the PDF viewer reports the PDF, not itself). */
  source: () => CaptureSource;
  onClose: () => void;
  /** Called with each successful lookup so the save shortcut can reuse it. */
  onResult: (result: LookupResult) => void;
  /** Shows a toast; the key is translated by the caller. */
  onToast: (key: PopupKey) => void;
}

function isEditableTarget(e: KeyboardEvent): boolean {
  const el = e.composedPath()[0];
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
}

/** Preact 11 no longer appends "px" to numeric style values. */
export const px = (n: number | undefined): string | undefined => (n === undefined ? undefined : `${Math.round(n)}px`);

/** Reads the size the browser's native resize handle wrote into the inline style, if any. */
function inlineSize(el: HTMLElement): Size | null {
  const width = parseFloat(el.style.width);
  const height = parseFloat(el.style.height);
  return Number.isFinite(width) && Number.isFinite(height) ? { width: Math.round(width), height: Math.round(height) } : null;
}

/**
 * Popup frame: default position right under the selection (see placePopup), draggable by its
 * top bar for this opening only, resizable from the bottom-right corner. The last resized size
 * is remembered (via the background) and used the next time.
 */
function usePopupFrame(info: SelectionInfo, initialMode: DisplayMode, savedSize: PopupSize | null) {
  const panel = useRef<HTMLDivElement>(null);
  const [userSize, setUserSize] = useState<Size | null>(savedSize);
  const [drag, setDrag] = useState<{ top: number; left: number } | null>(null);
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  // Estimated from the mode at opening, so toggling F does not make the popup jump above/below.
  const size: Size = userSize ?? { width: DEFAULT_WIDTH, height: ESTIMATED_HEIGHT[initialMode] };
  const place = placePopup(info.rect, size, viewport);

  // Remember a user resize. Content changes (lookup finishing, F toggle) change the box but not
  // the inline width/height, and `applied` tracks what we set ourselves (e.g. a width clamped to a
  // narrow window), so only a real drag of the resize handle is saved.
  const applied = useRef<Size | null>(null);
  applied.current = userSize ? { width: place.width, height: userSize.height } : null;
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      const now = inlineSize(el);
      const prev = applied.current;
      if (!now || (prev && prev.width === now.width && prev.height === now.height)) return;
      applied.current = now;
      setUserSize(now);
      clearTimeout(timer);
      timer = setTimeout(() => void send({ type: "set-popup-size", size: now }).catch(() => undefined), SAVE_SIZE_DELAY_MS);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);

  const startDrag = (e: PointerEvent) => {
    const el = panel.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    const move = (ev: PointerEvent) =>
      setDrag({
        // Keep at least the top bar reachable.
        top: Math.max(0, Math.min(ev.clientY - offsetY, viewport.height - 40)),
        left: Math.max(80 - rect.width, Math.min(ev.clientX - offsetX, viewport.width - 80)),
      });
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  };

  const frame: { top?: number; bottom?: number; left: number; maxHeight: number } = drag
    ? { top: drag.top, left: drag.left, maxHeight: Math.max(160, viewport.height - drag.top - GAP) }
    : place;
  const style: CSSProperties = {
    top: px(frame.top),
    bottom: px(frame.bottom),
    left: px(frame.left),
    maxHeight: px(frame.maxHeight),
    width: px(place.width),
    height: px(userSize?.height),
  };

  return { panel, style, startDrag };
}

export function LookupPopup({ info, mode: initialMode, tooLong, savedSize, source, onClose, onResult, onToast }: LookupPopupProps): JSX.Element {
  const [mode, setMode] = useState<DisplayMode>(initialMode);
  const [lookup, setLookup] = useState<LookupState>({ status: "loading" });
  const [save, setSave] = useState<SaveState>({ status: "idle" });
  const { panel, style, startDrag } = usePopupFrame(info, initialMode, savedSize);
  const t = useT(popupStrings);
  const ts = useT(sharedStrings);
  const closeLabel = t("closeKey", { label: ts("action.close") });

  const topBar = (
    <div class="et-bar">
      <div class="et-grip" onPointerDown={startDrag} title={t("drag")} aria-hidden="true">
        <span />
      </div>
      <button type="button" class="et-icon-btn et-close" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
        <IconClose size={20} />
      </button>
    </div>
  );

  // Run the lookup once per selection; then check whether this entry is already a card.
  useEffect(() => {
    if (tooLong) return;
    let alive = true;
    setLookup({ status: "loading" });
    setSave({ status: "idle" });
    void (async () => {
      const res = await send({ type: "lookup", text: info.text, context: info.context });
      if (!alive) return;
      if (isErrorResponse(res)) {
        setLookup({ status: "error", error: res.error });
        return;
      }
      setLookup({ status: "done", result: res });
      onResult(res);
      if (res.source !== "gemini") return;
      const card = await send({ type: "find-card", headword: res.headword, senseKey: res.contextSenseKey, sentence: info.context });
      if (!alive || !card || isErrorResponse(card)) return;
      setSave(card.hasSentence ? { status: "saved", card, label: "save.already" } : { status: "existing", card });
    })().catch(() => alive && setLookup({ status: "error", error: "internal" }));
    return () => {
      alive = false;
    };
  }, [info, tooLong]);

  const doSave = async () => {
    if (tooLong || save.status === "saving" || save.status === "saved") return;
    setSave({ status: "saving" });
    const result = lookup.status === "done" ? lookup.result : null;
    const res = await send({ type: "save", capture: toCapture(info, source(), Date.now()), result }).catch(() => null);
    if (!res || isErrorResponse(res)) {
      setSave({ status: "failed" });
      return;
    }
    const label: PopupKey = res.created ? "save.saved" : "save.added";
    setSave({ status: "saved", card: res.card, label });
    onToast(label);
  };

  const knownCard = save.status === "existing" || save.status === "saved" ? save.card : null;

  const toggleProductive = async () => {
    if (!knownCard) return;
    const res = await send({ type: "set-productive", cardId: knownCard.id, on: !knownCard.productive }).catch(() => null);
    if (!res || isErrorResponse(res)) return;
    setSave((prev) => (prev.status === "existing" || prev.status === "saved" ? { ...prev, card: res } : prev));
  };

  const toggleMode = () => setMode((m) => (m === "full" ? "compact" : "full"));

  // In-popup keys. Capture phase on window so they work wherever focus is, and so the
  // host page's own single-key shortcuts don't also fire while the popup is open.
  const keys = useRef({ doSave, toggleMode, toggleProductive, onClose });
  keys.current = { doSave, toggleMode, toggleProductive, onClose };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e)) return;
      const k = keys.current;
      const action = { Escape: k.onClose, s: k.doSave, f: k.toggleMode, p: k.toggleProductive }[
        e.key.length === 1 ? e.key.toLowerCase() : e.key
      ];
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      void action();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  if (tooLong) {
    return (
      <div class="et-popup" role="dialog" aria-label="English Tool" style={style} ref={panel}>
        {topBar}
        <p class="et-error">{t("tooLong", { max: MAX_SELECTION })}</p>
      </div>
    );
  }

  const fields = MODES[mode].lookup;
  const result = lookup.status === "done" ? lookup.result : null;

  return (
    <div class={`et-popup et-mode-${mode}`} role="dialog" aria-label="English Tool" style={style} ref={panel}>
      {topBar}
      {result ? (
        <>
          <div class="et-head">
            {fields
              .filter((f) => HEADER_FIELDS.has(f))
              .map((f) => (
                <Field key={f} id={f} result={result} context={info.context} />
              ))}
          </div>
          {result.source === "fallback" ? (
            <p class="et-notice">
              <span class="et-badge et-badge-fallback">{t("fallbackBadge")}</span>
              <button type="button" class="et-link" onClick={() => void send({ type: "open-options" })}>
                {t("addKey")}
              </button>
            </p>
          ) : null}
          <div class="et-body">
            {fields
              .filter((f) => !HEADER_FIELDS.has(f))
              .map((f) => (
                <Field key={f} id={f} result={result} context={info.context} />
              ))}
          </div>
        </>
      ) : (
        <>
          <div class="et-head">
            <div class="et-headword" lang="en">
              {info.text}
            </div>
          </div>
          {lookup.status === "loading" ? (
            <div class="et-skeleton" aria-busy="true" aria-label={t("loading")}>
              <span />
              <span />
              <span />
            </div>
          ) : (
            <p class="et-error">{lookup.status === "error" ? t(ERROR_KEY[lookup.error]) : ""}</p>
          )}
        </>
      )}

      <div class="et-actions">
        <button type="button" class="et-btn et-btn-primary" onClick={() => void doSave()} disabled={save.status === "saving" || save.status === "saved"}>
          {save.status === "saved"
            ? t(save.label)
            : save.status === "existing"
              ? t("save.addSentence")
              : save.status === "failed"
                ? t("save.retry")
                : ts("action.save")}{" "}
          <kbd>S</kbd>
        </button>
        <button type="button" class="et-btn" onClick={toggleMode}>
          {mode === "full" ? t("mode.compact") : t("mode.full")} <kbd>F</kbd>
        </button>
        <label class={knownCard ? "et-toggle" : "et-toggle et-disabled"} title={t("productive.hint")}>
          <input
            type="checkbox"
            checked={knownCard?.productive ?? false}
            disabled={!knownCard}
            onChange={() => void toggleProductive()}
          />
          {t("productive")} <kbd>P</kbd>
        </label>
      </div>
    </div>
  );
}
