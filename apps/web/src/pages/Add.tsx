import {
  MAX_SELECTION,
  MODES,
  lookup,
  newSchedule,
  saveCapture,
  setCardSets,
  type Card,
  type LookupResult,
} from "@english-tool/core";
import { IconAlert, useT } from "@english-tool/ui";
import { useEffect, useRef, useState } from "preact/hooks";
import { useApp, useData } from "../state/app";
import { enrichAndBackfill } from "../sync/runner";
import { Field } from "../ui/Field";
import { showToast } from "../ui/Toast";
import { addStrings } from "./add-strings";
import "./add.css";

/** The trimmed input a lookup was made for. */
interface LookupInput {
  text: string;
  context: string;
}

const sameInput = (a: LookupInput, b: LookupInput) => a.text === b.text && a.context === b.context;

/** Display-only card so the shared Field renderer can show a lookup result. */
function previewCard(result: LookupResult, sentence: string, now: number): Card {
  return {
    id: "preview",
    headword: result.headword,
    senseKey: result.contextSenseKey,
    kind: result.kind,
    status: "complete",
    data: result,
    contexts: sentence
      ? [{ sentence, formSeen: result.headword, sourceUrl: "", sourceTitle: "", seenAt: now }]
      : [],
    setIds: [],
    productive: false,
    schedules: { recognition: newSchedule(now), production: null },
    lastLookupLapseDay: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

export function Add() {
  const app = useApp();
  const data = useData();
  const t = useT(addStrings);
  const [text, setText] = useState("");
  const [context, setContext] = useState("");
  // A lookup result is kept with the input it was made for, and only used while that input
  // is still what the fields hold.
  const [looked, setLooked] = useState<{ input: LookupInput; result: LookupResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lookupFailed, setLookupFailed] = useState(false);

  const trimmed = text.trim();
  const input: LookupInput = { text: trimmed, context: context.trim() };
  // Read after an await: the input as the fields hold it now, not as this render saw it.
  const inputRef = useRef(input);
  inputRef.current = input;
  const result = looked && sameInput(looked.input, input) ? looked.result : null;
  const tooLong = trimmed.length > MAX_SELECTION;
  const canGo = data.ready && trimmed.length > 0 && !tooLong && !busy;

  const doLookup = async (asked: LookupInput): Promise<LookupResult | null> => {
    try {
      return await lookup(asked, app.lookupDeps);
    } catch {
      return null;
    }
  };

  const onLookup = async (e: Event) => {
    e.preventDefault();
    if (!canGo) return;
    const asked = input;
    setBusy(true);
    setLookupFailed(false);
    const r = await doLookup(asked);
    // The fields changed while the lookup ran: this result is for text no longer there.
    if (sameInput(inputRef.current, asked)) {
      setLooked(r ? { input: asked, result: r } : null);
      setLookupFailed(r === null);
    }
    setBusy(false);
  };

  const onSave = async () => {
    if (!canGo) return;
    setBusy(true);
    try {
      // `result` only ever matches `input`, the text saved below.
      const r = result ?? (await doLookup(input));
      const now = app.now();
      const { card, created } = await saveCapture(
        app.repo,
        {
          text: trimmed,
          context: {
            sentence: context.trim() || trimmed,
            formSeen: trimmed,
            // A manual card: no URL and no title, so synced data does not depend on the UI
            // language. It is shown as "Added manually" (useSourceLabel).
            sourceUrl: "",
            sourceTitle: "",
            seenAt: now,
          },
        },
        r,
        now,
      );
      // Only the active set, and only if it still exists.
      const liveSetIds = new Set(data.sets.filter((s) => s.deletedAt === null).map((s) => s.id));
      const wanted = card.setIds.filter((s) => liveSetIds.has(s));
      const differs = wanted.length !== card.setIds.length || wanted.some((id, i) => id !== card.setIds[i]);
      if (created && differs) await setCardSets(app.repo, card.id, wanted, now);
      app.changed();
      showToast(
        card.status === "pending" ? t("savedPending") : created ? t("savedNew") : t("savedContext"),
        "ok",
      );
      // Fill pending cards (this one included) and backfill old ones, under the cross-tab locks.
      void enrichAndBackfill(app);
      setText("");
      setContext("");
      setLooked(null);
      setLookupFailed(false);
    } catch {
      showToast(t("saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  // Ctrl+S / Ctrl+Enter saves, also while typing in a field.
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key.toLowerCase() === "s" || e.key === "Enter") {
        e.preventDefault();
        if (!e.repeat) void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const reset = () => {
    setLooked(null);
    setLookupFailed(false);
  };

  if (!data.ready) {
    return (
      <div class="add">
        <div class="page-head"><h1>{t("title")}</h1></div>
        {data.error ? (
          <div class="state state-error" role="alert">
            <span class="state-icon"><IconAlert /></span>
            <p class="state-title">{t("errorTitle")}</p>
            <p class="state-text">{t("errorText")}</p>
            <div class="state-actions">
              <button type="button" class="btn-primary" onClick={() => app.changed()}>{t("retry")}</button>
            </div>
          </div>
        ) : (
          <div class="state state-loading" role="status">
            <span class="spinner" aria-hidden="true" />
            <p class="state-text">{t("loading")}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div class="add">
      <div class="page-head"><h1>{t("title")}</h1></div>
      <form class="surface add-form" onSubmit={(e) => void onLookup(e)}>
        <div class="field">
          <label class="field-label" for="add-text">{t("text")}</label>
          <input
            id="add-text"
            type="text"
            value={text}
            maxLength={MAX_SELECTION + 50}
            autoFocus
            autoComplete="off"
            spellcheck={false}
            aria-invalid={tooLong ? "true" : undefined}
            aria-describedby={tooLong ? "add-text-error" : "add-text-hint"}
            onInput={(e) => {
              setText(e.currentTarget.value);
              reset();
            }}
          />
          {tooLong ? (
            <span id="add-text-error" class="field-error" role="alert">{t("tooLong", { max: MAX_SELECTION })}</span>
          ) : (
            <span id="add-text-hint" class="field-hint">{t("textHint")}</span>
          )}
        </div>
        <div class="field">
          <label class="field-label" for="add-context">{t("context")}</label>
          <textarea
            id="add-context"
            value={context}
            aria-describedby="add-context-hint"
            onInput={(e) => {
              setContext(e.currentTarget.value);
              reset();
            }}
          />
          <span id="add-context-hint" class="field-hint">{t("contextHint")}</span>
        </div>
        <div class="add-actions">
          <button type="submit" class="btn-primary" disabled={!canGo}>
            {busy ? <span class="spinner" aria-hidden="true" /> : null}
            {busy ? t("looking") : t("lookup")} <kbd class="kbd-hint" aria-hidden="true">Enter</kbd>
          </button>
          <button type="button" disabled={!canGo} onClick={() => void onSave()}>
            {t("save")} <kbd class="kbd-hint" aria-hidden="true">Ctrl+S</kbd>
          </button>
        </div>
      </form>

      {lookupFailed ? (
        <div class="notice notice-warn" role="status">
          <IconAlert />
          <span>{t("lookupFailed")}</span>
        </div>
      ) : null}

      {result ? (
        <section class="surface add-result" aria-label={t("resultLabel")}>
          {result.source === "fallback" ? <p class="muted add-fallback">{t("fallback")}</p> : null}
          {(() => {
            const card = previewCard(result, context.trim(), app.now());
            return MODES.full.lookup.map((f) => <Field key={f} id={f} card={card} />);
          })()}
        </section>
      ) : null}
    </div>
  );
}
