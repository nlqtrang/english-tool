import {
  MAX_SELECTION,
  MODES,
  enrichAllPending,
  lookup,
  newSchedule,
  saveCapture,
  setCardSets,
  type Card,
  type LookupResult,
} from "@english-tool/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { useApp, useData } from "../state/app";
import { Field } from "../ui/Field";
import { showToast } from "../ui/Toast";
import "./cards.css";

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
      ? [{ sentence, formSeen: result.headword, sourceUrl: "", sourceTitle: "Thêm thủ công", seenAt: now }]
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
  const [text, setText] = useState("");
  const [context, setContext] = useState("");
  // A lookup result is kept with the input it was made for, and only used while that input
  // is still what the fields hold.
  const [looked, setLooked] = useState<{ input: LookupInput; result: LookupResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lookupFailed, setLookupFailed] = useState(false);

  useEffect(() => {
    const { fetchFn, getApiKey } = app.lookupDeps;
    void enrichAllPending(app.repo, { fetchFn, getApiKey, now: app.now })
      .then((n) => {
        if (n > 0) app.changed();
      })
      .catch(() => undefined);
  }, [app]);

  const trimmed = text.trim();
  const input: LookupInput = { text: trimmed, context: context.trim() };
  // Read after an await: the input as the fields hold it now, not as this render saw it.
  const inputRef = useRef(input);
  inputRef.current = input;
  const result = looked && sameInput(looked.input, input) ? looked.result : null;
  const tooLong = trimmed.length > MAX_SELECTION;
  const canGo = trimmed.length > 0 && !tooLong && !busy;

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
            sourceUrl: "",
            sourceTitle: "Thêm thủ công",
            seenAt: now,
          },
        },
        r,
        now,
      );
      // Only the active set, and only if it still exists.
      const liveSetIds = new Set(data.sets.filter((s) => s.deletedAt === null).map((s) => s.id));
      const wanted = card.setIds.filter((s) => liveSetIds.has(s));
      if (created && wanted.length !== card.setIds.length) await setCardSets(app.repo, card.id, wanted, now);
      app.changed();
      showToast(card.status === "pending" ? "Đã lưu ✓ — sẽ tra nghĩa sau" : created ? "Đã lưu ✓" : "Đã lưu ✓ — thêm ngữ cảnh mới");
      setText("");
      setContext("");
      setLooked(null);
      setLookupFailed(false);
    } catch {
      showToast("Không lưu được, thử lại sau");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setLooked(null);
    setLookupFailed(false);
  };

  return (
    <div>
      <h1>Thêm</h1>
      <form class="card-section form-grid" onSubmit={(e) => void onLookup(e)}>
        <label>
          Từ / cụm từ / câu
          <input
            type="text"
            value={text}
            maxLength={MAX_SELECTION + 50}
            autoFocus
            onInput={(e) => {
              setText(e.currentTarget.value);
              reset();
            }}
          />
          {tooLong ? <span class="status-bad">Tối đa {MAX_SELECTION} ký tự.</span> : null}
        </label>
        <label>
          Câu ngữ cảnh (tuỳ chọn)
          <textarea
            value={context}
            onInput={(e) => {
              setContext(e.currentTarget.value);
              reset();
            }}
          />
        </label>
        <div class="row">
          <button type="submit" class="primary" disabled={!canGo}>{busy ? "Đang tra…" : "Tra"}</button>
          <button type="button" disabled={!canGo} onClick={() => void onSave()}>Lưu</button>
        </div>
      </form>

      {lookupFailed ? (
        <p class="notice">Không tra được lúc này. Bạn vẫn có thể lưu, thẻ sẽ được tra nghĩa sau.</p>
      ) : null}

      {result ? (
        <section class="card-section" aria-label="Kết quả tra">
          {result.source === "fallback" ? (
            <p class="muted">Kết quả cơ bản (chưa có Gemini); thẻ sẽ được tra lại đầy đủ sau.</p>
          ) : null}
          {(() => {
            const card = previewCard(result, context.trim(), app.now());
            return MODES.full.lookup.map((f) => <Field key={f} id={f} card={card} />);
          })()}
        </section>
      ) : null}
    </div>
  );
}
