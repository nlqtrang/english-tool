import { useEffect, useRef, useState } from "preact/hooks";
import {
  buildQueue,
  reviewCard,
  setProductive,
  type Direction,
  type QueueItem,
  type Rating,
} from "@english-tool/core";
import { href, type ReviewFilter } from "../router";
import { useApp, useData } from "../state/app";
import { speak } from "../ui/Field";
import { useShortcuts } from "../ui/shortcuts";
import { showToast } from "../ui/Toast";
import { CardView } from "./review/CardView";
import { filterKey, Start } from "./review/Start";
import { useRevealKey } from "./review/useRevealKey";
import "./review.css";

interface Session {
  queue: QueueItem[];
  pos: number;
  revealed: boolean;
  flipped: boolean;
  counts: Record<Rating, number>;
}

const RATINGS: { rating: Rating; label: string; key: string }[] = [
  { rating: "again", label: "Quên", key: "1" },
  { rating: "hard", label: "Khó", key: "2" },
  { rating: "good", label: "Nhớ", key: "3" },
  { rating: "easy", label: "Dễ", key: "4" },
];
const REPEAT_WITHIN_MS = 10 * 60_000;

function opposite(d: Direction): Direction {
  return d === "recognition" ? "production" : "recognition";
}

export function Review({ filter }: { filter: ReviewFilter }) {
  const app = useApp();
  const data = useData();
  // useData() starts with an empty placeholder object; the first real read replaces it.
  const placeholder = useRef(data);
  const ready = data !== placeholder.current;

  const [selected, setSelected] = useState<ReviewFilter>(filter);
  const routeKey = filterKey(filter);
  useEffect(() => setSelected(filter), [routeKey]);

  const [session, setSession] = useState<Session | null>(null);
  const busy = useRef(false);
  const region = useRef<HTMLDivElement>(null);

  const item = session ? session.queue[session.pos] : undefined;
  const card = item ? data.cards.find((c) => c.id === item.cardId && c.deletedAt === null) : undefined;

  useEffect(() => {
    region.current?.focus({ preventScroll: true });
  }, [session?.pos, session?.revealed]);

  // A card deleted by a sync mid-session is skipped.
  useEffect(() => {
    if (session && item && !card && ready) {
      setSession((p) => (p ? { ...p, pos: p.pos + 1, revealed: false } : p));
    }
  }, [session?.pos, card, ready]);

  const start = () => {
    const queue = buildQueue(data.cards, selected, app.now());
    if (queue.length === 0) return;
    setSession({ queue, pos: 0, revealed: false, flipped: false, counts: { again: 0, hard: 0, good: 0, easy: 0 } });
  };

  const reveal = () => setSession((p) => (p && !p.revealed ? { ...p, revealed: true } : p));
  const flip = () => setSession((p) => (p ? { ...p, flipped: !p.flipped } : p));

  const rate = async (rating: Rating) => {
    if (!session || !session.revealed || !item || busy.current) return;
    busy.current = true;
    try {
      const now = app.now();
      const updated = await reviewCard(app.repo, item.cardId, item.direction, rating, now);
      const sched = updated.schedules[item.direction];
      const again: QueueItem | null =
        sched !== null && sched.due <= now + REPEAT_WITHIN_MS
          ? { cardId: item.cardId, direction: item.direction, due: sched.due }
          : null;
      setSession((p) =>
        p
          ? {
              ...p,
              queue: again ? [...p.queue, again] : p.queue,
              pos: p.pos + 1,
              revealed: false,
              counts: { ...p.counts, [rating]: p.counts[rating] + 1 },
            }
          : p,
      );
      app.changed();
    } catch {
      showToast("Không lưu được lượt ôn");
    } finally {
      busy.current = false;
    }
  };

  const toggleMode = async () => {
    try {
      const s = await app.repo.getSettings();
      await app.repo.putSettings({ ...s, displayMode: s.displayMode === "full" ? "compact" : "full" });
      app.changed();
    } catch {
      showToast("Không lưu được cài đặt");
    }
  };

  const toggleProductive = async () => {
    if (!card) return;
    try {
      const current = await app.repo.get(card.id);
      if (!current) return;
      await setProductive(app.repo, card.id, !current.productive, app.now());
      app.changed();
    } catch {
      showToast("Không lưu được thay đổi");
    }
  };

  const play = () => {
    if (card?.data) speak(card.data);
  };
  const edit = () => {
    if (card) window.location.hash = href({ page: "card", id: card.id });
  };

  const active = session !== null && card !== undefined;
  const onMode = () => void toggleMode();
  const onProductive = () => void toggleProductive();
  useShortcuts(
    {
      "1": () => void rate("again"),
      "2": () => void rate("hard"),
      "3": () => void rate("good"),
      "4": () => void rate("easy"),
      d: flip,
      D: flip,
      m: onMode,
      M: onMode,
      p: onProductive,
      P: onProductive,
      r: play,
      R: play,
      e: edit,
      E: edit,
    },
    active,
  );
  useRevealKey(reveal, active && session !== null && !session.revealed);

  if (!session) {
    return (
      <Start
        ready={ready}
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
    return (
      <section class="card-section rv-done">
        <h1>Xong! Hết thẻ đến hạn 🎉</h1>
        <ul class="rv-counts">
          {RATINGS.map((r) => (
            <li key={r.rating}>
              <strong>{session.counts[r.rating]}</strong> {r.label}
            </li>
          ))}
        </ul>
        <button type="button" class="primary" onClick={() => setSession(null)}>
          Quay lại
        </button>
      </section>
    );
  }

  if (!card || !item) return <p class="muted">Đang tải…</p>;

  const shown = session.flipped ? opposite(item.direction) : item.direction;
  const mode = data.settings.displayMode;
  return (
    <div class="rv-session">
      <div class="rv-progress row">
        <span class="muted" role="status">
          {session.pos + 1} / {session.queue.length}
        </span>
        <button type="button" onClick={() => setSession(null)}>
          Dừng
        </button>
      </div>
      <div class="rv-region" ref={region} tabIndex={-1} key={session.pos}>
        <CardView card={card} direction={shown} mode={mode} revealed={session.revealed} />
      </div>
      {session.revealed ? (
        <div class="rv-rate" role="group" aria-label="Đánh giá">
          {RATINGS.map((r) => (
            <button key={r.rating} type="button" class={`rv-rate-${r.rating}`} onClick={() => void rate(r.rating)}>
              <span>{r.label}</span>
              <kbd>{r.key}</kbd>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" class="primary rv-show" onClick={reveal}>
          Xem mặt sau
        </button>
      )}
      <div class="rv-tools row">
        <button type="button" onClick={flip} aria-pressed={session.flipped} title="Phím D">
          Đảo chiều
        </button>
        <div class="seg" role="group" aria-label="Chế độ hiển thị" title="Phím M">
          <button type="button" aria-pressed={mode === "full"} onClick={() => mode !== "full" && onMode()}>
            Đầy đủ
          </button>
          <button type="button" aria-pressed={mode === "compact"} onClick={() => mode !== "compact" && onMode()}>
            Ngắn gọn
          </button>
        </div>
        <button type="button" aria-pressed={card.productive} onClick={onProductive} title="Phím P">
          Muốn dùng được từ này
        </button>
        <button type="button" aria-label="Nghe phát âm" onClick={play} title="Phím R">
          🔊
        </button>
        <a class="btn" href={href({ page: "card", id: card.id })} title="Phím E">
          Sửa
        </a>
      </div>
    </div>
  );
}
