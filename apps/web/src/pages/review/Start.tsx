import { useMemo } from "preact/hooks";
import { buildQueue, cardTags, type Card, type CardSet, type ReviewFilter } from "@english-tool/core";

export function filterKey(f: ReviewFilter): string {
  return f.kind === "all" ? "all" : f.kind === "set" ? `set:${f.setId}` : `tag:${f.tag}`;
}

function parseKey(k: string): ReviewFilter {
  if (k.startsWith("set:")) return { kind: "set", setId: k.slice(4) };
  if (k.startsWith("tag:")) return { kind: "tag", tag: k.slice(4) };
  return { kind: "all" };
}

export function Start({
  ready,
  cards,
  sets,
  filter,
  now,
  onFilter,
  onStart,
}: {
  ready: boolean;
  cards: Card[];
  sets: CardSet[];
  filter: ReviewFilter;
  now: number;
  onFilter: (f: ReviewFilter) => void;
  onStart: () => void;
}) {
  const options = useMemo(() => {
    const due = (f: ReviewFilter) => buildQueue(cards, f, now).length;
    const tags = [...new Set(cards.filter((c) => c.deletedAt === null).flatMap(cardTags))].sort();
    const list: { key: string; label: string }[] = [{ key: "all", label: `Tất cả (${due({ kind: "all" })})` }];
    for (const s of sets.filter((x) => x.deletedAt === null)) {
      list.push({ key: `set:${s.id}`, label: `Bộ: ${s.name} (${due({ kind: "set", setId: s.id })})` });
    }
    for (const t of tags) list.push({ key: `tag:${t}`, label: `Tag: ${t} (${due({ kind: "tag", tag: t })})` });
    const cur = filterKey(filter);
    if (!list.some((o) => o.key === cur)) list.push({ key: cur, label: `${cur} (${due(filter)})` });
    return list;
  }, [cards, sets, filter, now]);

  const count = ready ? buildQueue(cards, filter, now).length : 0;
  return (
    <section class="card-section rv-start">
      <h1>Ôn tập</h1>
      <label class="rv-filter">
        <span class="label">Bộ lọc</span>
        <select
          value={filterKey(filter)}
          disabled={!ready}
          onChange={(e) => onFilter(parseKey(e.currentTarget.value))}
        >
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {ready ? (
        <p class="rv-due" role="status">
          {count > 0 ? `${count} lượt ôn đến hạn` : "Chưa có thẻ nào đến hạn."}
        </p>
      ) : (
        <p class="muted" role="status">Đang tải…</p>
      )}
      <button type="button" class="primary rv-go" disabled={!ready || count === 0} onClick={onStart}>
        Bắt đầu
      </button>
    </section>
  );
}
