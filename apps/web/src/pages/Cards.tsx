import { cardTags, type Card } from "@english-tool/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { href } from "../router";
import { useData } from "../state/app";
import { useShortcuts } from "../ui/shortcuts";
import "./cards.css";

const REGISTER_ICON: Record<string, string> = { common: "🗣", formal: "📝", academic: "🎓" };

function dueLabel(card: Card): string {
  return new Date(card.schedules.recognition.due).toLocaleDateString("vi-VN");
}

function isInteractive(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && t.closest("button, a, input, textarea, select, [contenteditable]") !== null;
}

export function Cards() {
  const data = useData();
  const firstData = useRef(data);
  const ready = data !== firstData.current;
  const [query, setQuery] = useState("");
  const [setFilter, setSetFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [selected, setSelected] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  const liveSets = useMemo(() => data.sets.filter((s) => s.deletedAt === null), [data.sets]);
  const live = useMemo(
    () => data.cards.filter((c) => c.deletedAt === null).sort((a, b) => b.createdAt - a.createdAt),
    [data.cards],
  );
  const allTags = useMemo(() => [...new Set(live.flatMap(cardTags))].sort(), [live]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return live.filter((c) => {
      if (setFilter && !c.setIds.includes(setFilter)) return false;
      if (tagFilter && !cardTags(c).includes(tagFilter)) return false;
      if (!q) return true;
      return c.headword.toLowerCase().includes(q) || (c.data?.meaningVi ?? "").toLowerCase().includes(q);
    });
  }, [live, query, setFilter, tagFilter]);

  const count = shown.length;
  const index = count === 0 ? -1 : Math.min(selected, count - 1);

  const move = (delta: number) => {
    if (count === 0) return;
    setSelected(Math.max(0, Math.min(count - 1, index + delta)));
  };
  const open = () => {
    const card = shown[index];
    if (card) window.location.hash = href({ page: "card", id: card.id });
  };

  useShortcuts({
    j: () => move(1),
    J: () => move(1),
    k: () => move(-1),
    K: () => move(-1),
    "/": () => searchRef.current?.focus(),
  });

  // Enter opens the selected card only when focus is not on a control, so Enter on a link/button stays native.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.altKey || isInteractive(e.target)) return;
      e.preventDefault();
      open();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    document.querySelector('.card-row[data-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!ready) return <h1>Thẻ</h1>;

  return (
    <div>
      <h1>Thẻ ({live.length})</h1>
      <div class="toolbar">
        <input
          ref={searchRef}
          class="grow"
          type="search"
          placeholder="Tìm từ hoặc nghĩa (/)"
          aria-label="Tìm thẻ"
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setSelected(0);
          }}
        />
        <select
          aria-label="Lọc theo bộ"
          value={setFilter}
          onChange={(e) => {
            setSetFilter(e.currentTarget.value);
            setSelected(0);
          }}
        >
          <option value="">Mọi bộ</option>
          {liveSets.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select
          aria-label="Lọc theo tag"
          value={tagFilter}
          onChange={(e) => {
            setTagFilter(e.currentTarget.value);
            setSelected(0);
          }}
        >
          <option value="">Mọi tag</option>
          {allTags.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>
      {count === 0 ? (
        <p class="muted">{live.length === 0 ? "Chưa có thẻ nào. Hãy thêm từ ở mục Thêm." : "Không có thẻ phù hợp."}</p>
      ) : (
        <ul class="card-list">
          {shown.map((c, i) => (
            <li key={c.id}>
              <a class="card-row" href={href({ page: "card", id: c.id })} data-selected={i === index ? "true" : "false"}>
                <span class="hw">
                  {c.data && REGISTER_ICON[c.data.register] ? `${REGISTER_ICON[c.data.register]} ` : ""}
                  {c.headword}
                </span>
                <span class="meta">
                  {c.status === "pending" ? <span class="badge badge-pending">Đang chờ</span> : null}
                  <span>{dueLabel(c)}</span>
                </span>
                {c.data?.meaningVi ? <span class="mean">{c.data.meaningVi}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
