import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  buildQueue,
  reviewCard,
  setProductive,
  type Direction,
  type DisplayMode,
  type QueueItem,
  type Rating,
} from "@english-tool/core";
import { IconClose, IconEdit, IconStar, IconSwap, sharedStrings, useT } from "@english-tool/ui";
import { href, type ReviewFilter } from "../router";
import { useApp, useData } from "../state/app";
import { speak } from "../ui/Field";
import { useShortcuts } from "../ui/shortcuts";
import { showToast } from "../ui/Toast";
import { CardView } from "./review/CardView";
import { Done } from "./review/Done";
import { RatingBar, RATINGS } from "./review/RatingBar";
import { leaveForEdit, resumeSession, type Session } from "./review/session";
import { filterKey, Start } from "./review/Start";
import { reviewStrings } from "./review/strings";
import { useRevealKey } from "./review/useRevealKey";
import "./review.css";

const REPEAT_WITHIN_MS = 10 * 60_000;
const ZERO_COUNTS: Record<Rating, number> = { again: 0, hard: 0, good: 0, easy: 0 };

function opposite(d: Direction): Direction {
  return d === "recognition" ? "production" : "recognition";
}

export function Review({ filter }: { filter: ReviewFilter }) {
  const app = useApp();
  const data = useData();
  const t = useT(reviewStrings);
  const ts = useT(sharedStrings);

  const [selected, setSelected] = useState<ReviewFilter>(filter);
  const routeKey = filterKey(filter);
  useEffect(() => setSelected(filter), [routeKey]);

  // A session left for card edit (E) is resumed on the way back; see review/session.ts.
  const [session, setSession] = useState<Session | null>(resumeSession);

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const region = useRef<HTMLDivElement>(null);

  const item = session ? session.queue[session.pos] : undefined;
  const card = item ? data.cards.find((c) => c.id === item.cardId && c.deletedAt === null) : undefined;
  // Fixed per card face, so the interval preview does not change while the user looks at it.
  const shownAt = useMemo(() => app.now(), [app, session?.pos, session?.revealed]);

  // Focus follows the card (also once it first appears after loading, e.g. back from edit).
  const hasCard = card !== undefined;
  useEffect(() => {
    region.current?.focus({ preventScroll: true });
  }, [session?.pos, session?.revealed, hasCard]);

  // A card deleted meanwhile (sync, another tab, card edit) is skipped.
  useEffect(() => {
    if (session && item && !card && data.ready) {
      setSession((p) => (p ? { ...p, pos: p.pos + 1, revealed: false, failed: null } : p));
    }
  }, [session?.pos, card, data.ready]);

  const start = () => {
    const queue = buildQueue(data.cards, selected, app.now());
    if (queue.length === 0) return;
    setSession({ queue, pos: 0, revealed: false, flipped: false, counts: ZERO_COUNTS, failed: null });
  };

  const reveal = () => setSession((p) => (p && !p.revealed ? { ...p, revealed: true } : p));
  const flip = () => setSession((p) => (p ? { ...p, flipped: !p.flipped } : p));
  const skip = () => setSession((p) => (p ? { ...p, pos: p.pos + 1, revealed: false, failed: null } : p));
  const end = () => {
    const rated = session ? RATINGS.some((r) => session.counts[r.rating] > 0) : false;
    // With reviews done, show the summary; otherwise straight back to the start screen.
    setSession((p) => (p && rated ? { ...p, pos: p.queue.length, revealed: false, failed: null } : null));
  };

  const rate = async (rating: Rating) => {
    if (!session || !session.revealed || !item || busyRef.current) return;
    const pos = session.pos;
    busyRef.current = true;
    setBusy(true);
    try {
      const now = app.now();
      const updated = await app.withWriteLock(() =>
        reviewCard(app.repoInLock, item.cardId, item.direction, rating, now),
      );
      const sched = updated.schedules[item.direction];
      const again: QueueItem | null =
        sched !== null && sched.due <= now + REPEAT_WITHIN_MS
          ? { cardId: item.cardId, direction: item.direction, due: sched.due }
          : null;
      setSession((p) =>
        p && p.pos === pos
          ? {
              ...p,
              queue: again ? [...p.queue, again] : p.queue,
              pos: p.pos + 1,
              revealed: false,
              failed: null,
              counts: { ...p.counts, [rating]: p.counts[rating] + 1 },
            }
          : p,
      );
      app.changed();
    } catch {
      // The session stays on this card: the user can try again or skip it.
      setSession((p) => (p && p.pos === pos ? { ...p, failed: rating } : p));
      showToast(t("rate.failed"), "error");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const setMode = async (mode: DisplayMode) => {
    try {
      await app.updateSettings({ displayMode: mode });
    } catch {
      showToast(ts("error.saveFailed"), "error");
    }
  };
  const mode = data.settings.displayMode;
  const toggleMode = () => void setMode(mode === "full" ? "compact" : "full");

  const toggleProductive = async () => {
    if (!card) return;
    const id = card.id;
    try {
      await app.withWriteLock(async () => {
        const current = await app.repoInLock.get(id);
        if (!current || current.deletedAt !== null) return;
        await setProductive(app.repoInLock, id, !current.productive, app.now());
      });
      app.changed();
    } catch {
      showToast(ts("error.saveFailed"), "error");
    }
  };
  const onProductive = () => void toggleProductive();

  const shown = session && item ? (session.flipped ? opposite(item.direction) : item.direction) : "recognition";
  // The pronunciation gives the answer away on a Vietnamese front: only offer it once revealed.
  const spoken = card?.data ?? null;
  const canSpeak = spoken !== null && spoken.kind !== "sentence" && (shown === "recognition" || session?.revealed === true);
  const play = () => {
    if (canSpeak && spoken) speak(spoken);
  };

  const editHref = card ? href({ page: "card", id: card.id }) : "";
  // Hands over the session as rendered now (an effect could still be waiting for the next paint).
  const prepareEdit = () => leaveForEdit(href({ page: "review", filter }), session);
  const edit = () => {
    if (!card) return;
    prepareEdit();
    window.location.hash = editHref;
  };
  // A plain click leaves this tab for card edit; a Ctrl/Cmd/Shift click opens it elsewhere.
  const onEditClick = (e: MouseEvent) => {
    if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) prepareEdit();
  };

  const active = session !== null && item !== undefined && card !== undefined;
  const revealed = session !== null && active && session.revealed;
  const rateKey = (r: Rating) => () => void rate(r);
  useShortcuts(
    {
      "1": rateKey("again"),
      "2": rateKey("hard"),
      "3": rateKey("good"),
      "4": rateKey("easy"),
      d: flip,
      D: flip,
      m: toggleMode,
      M: toggleMode,
      p: onProductive,
      P: onProductive,
      r: play,
      R: play,
      e: edit,
      E: edit,
      Escape: end,
      ...(session?.failed ? { s: skip, S: skip } : {}),
    },
    active,
  );
  useRevealKey(reveal, active && !revealed);

  if (!session) {
    return (
      <Start
        ready={data.ready}
        error={data.error}
        cards={data.cards}
        sets={data.sets}
        filter={selected}
        now={app.now()}
        onFilter={setSelected}
        onStart={start}
      />
    );
  }

  if (session.pos >= session.queue.length) {
    return <Done counts={session.counts} onBack={() => setSession(null)} />;
  }

  const total = session.queue.length;
  const head = (
    <div class="rv-head">
      <h1 class="sr-only">{t("title")}</h1>
      <span class="rv-pos" aria-hidden="true">
        {t("progress", { pos: session.pos + 1, total })}
      </span>
      <div
        class="progress grow"
        role="progressbar"
        aria-label={t("progress.label")}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={session.pos}
        aria-valuetext={t("progress", { pos: session.pos + 1, total })}
      >
        <div class="progress-bar" style={{ width: `${(session.pos / total) * 100}%` }} />
      </div>
      <button
        type="button"
        class="btn-ghost rv-end"
        title={t("key.title", { action: t("end"), key: "Esc" })}
        aria-keyshortcuts="Escape"
        onClick={end}
      >
        <IconClose />
        <span>{t("end")}</span>
      </button>
    </div>
  );

  if (!active || !item || !card) {
    return (
      <div class="rv-session">
        {head}
        <div class="state state-loading" role="status">
          <div class="spinner" aria-hidden="true" />
          <p class="state-text">{ts("state.loading")}</p>
        </div>
      </div>
    );
  }

  const schedule = card.schedules[item.direction];
  const failedKey = RATINGS.find((r) => r.rating === session.failed)?.key;
  const keyTitle = (action: string, key: string) => t("key.title", { action, key });
  // Pronunciation has its own button next to the IPA (Field); R plays it from the keyboard.
  const tools = (
    <>
      <button
        type="button"
        class="icon-btn rv-star"
        aria-label={t("productive")}
        aria-pressed={card.productive}
        title={keyTitle(t("productive"), "P")}
        aria-keyshortcuts="P"
        onClick={onProductive}
      >
        <IconStar />
      </button>
      <a
        class="btn icon-btn"
        href={editHref}
        aria-label={t("edit")}
        title={keyTitle(t("edit"), "E")}
        aria-keyshortcuts="E"
        onClick={onEditClick}
      >
        <IconEdit />
      </a>
    </>
  );

  return (
    <div class="rv-session">
      {head}
      <div class="rv-region" ref={region} tabIndex={-1}>
        <CardView
          key={`${session.pos}:${session.revealed ? "back" : "front"}`}
          card={card}
          direction={shown}
          mode={mode}
          revealed={session.revealed}
          tools={tools}
        />
      </div>

      {revealed ? (
        <div class="rv-answer">
          {session.failed ? (
            <div class="notice notice-error rv-failed" role="alert">
              <div class="grow">
                <p>
                  <strong>{t("rate.failed")}</strong> {t("rate.failedHelp")}
                </p>
              </div>
              <div class="row">
                <button type="button" aria-keyshortcuts={failedKey} onClick={rateKey(session.failed)}>
                  {ts("action.retry")}
                  <kbd class="kbd-hint" aria-hidden="true">
                    {failedKey}
                  </kbd>
                </button>
                <button type="button" aria-keyshortcuts="S" onClick={skip}>
                  {t("skip")}
                  <kbd class="kbd-hint" aria-hidden="true">
                    S
                  </kbd>
                </button>
              </div>
            </div>
          ) : null}
          {schedule ? <RatingBar schedule={schedule} now={shownAt} busy={busy} onRate={(r) => void rate(r)} /> : null}
        </div>
      ) : (
        <button type="button" class="btn-primary btn-lg btn-block rv-show" aria-keyshortcuts="Space" onClick={reveal}>
          {t("show")}
          <kbd class="kbd-hint" aria-hidden="true">
            Space
          </kbd>
        </button>
      )}

      <div class="rv-tools">
        <button
          type="button"
          class="btn-ghost"
          aria-pressed={session.flipped}
          aria-keyshortcuts="D"
          title={keyTitle(t("flip"), "D")}
          onClick={flip}
        >
          <IconSwap />
          <span>{t("flip")}</span>
          <kbd class="kbd-hint" aria-hidden="true">
            D
          </kbd>
        </button>
        <div class="rv-mode">
          <div class="seg" role="group" aria-label={t("mode.label")} title={keyTitle(t("mode.label"), "M")}>
            <button type="button" aria-pressed={mode === "full"} aria-keyshortcuts="M" onClick={() => void setMode("full")}>
              {t("mode.full")}
            </button>
            <button
              type="button"
              aria-pressed={mode === "compact"}
              aria-keyshortcuts="M"
              onClick={() => void setMode("compact")}
            >
              {t("mode.compact")}
            </button>
          </div>
          <kbd class="kbd-hint" aria-hidden="true">
            M
          </kbd>
        </div>
      </div>

      <p class="rv-keys kbd-hint" aria-hidden="true">
        <span>
          <kbd>Space</kbd> {t("show")}
        </span>
        <span>
          <kbd>1</kbd>–<kbd>4</kbd> {t("keys.rate")}
        </span>
        <span>
          <kbd>P</kbd> {t("productive")}
        </span>
        <span>
          <kbd>R</kbd> {ts("speak")}
        </span>
        <span>
          <kbd>E</kbd> {t("edit")}
        </span>
        <span>
          <kbd>Esc</kbd> {t("keys.end")}
        </span>
      </p>
    </div>
  );
}
