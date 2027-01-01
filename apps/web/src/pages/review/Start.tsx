import { useMemo } from "preact/hooks";
import { buildQueue, cardTags, type Card, type CardSet, type ReviewFilter } from "@english-tool/core";
import {
  IconAdd,
  IconAlert,
  IconCheck,
  IconInbox,
  IconWarning,
  localeOf,
  sharedStrings,
  useLang,
  useT,
} from "@english-tool/ui";
import { href } from "../../router";
import { plural } from "./format";
import { reviewStrings } from "./strings";
import { useRevealKey } from "./useRevealKey";

export function filterKey(f: ReviewFilter): string {
  return f.kind === "all" ? "all" : f.kind === "set" ? `set:${f.setId}` : `tag:${f.tag}`;
}

function parseKey(k: string): ReviewFilter {
  if (k.startsWith("set:")) return { kind: "set", setId: k.slice(4) };
  if (k.startsWith("tag:")) return { kind: "tag", tag: k.slice(4) };
  return { kind: "all" };
}

function Loading() {
  const ts = useT(sharedStrings);
  return (
    <div class="state state-loading" role="status">
      <div class="spinner" aria-hidden="true" />
      <p class="state-text">{ts("state.loading")}</p>
    </div>
  );
}

function LoadError() {
  const t = useT(reviewStrings);
  return (
    <div class="state state-error" role="alert">
      <div class="state-icon" aria-hidden="true">
        <IconAlert size={28} />
      </div>
      <p class="state-title">{t("error.title")}</p>
      <p class="state-text">{t("error.text")}</p>
      <div class="state-actions">
        <button type="button" onClick={() => window.location.reload()}>
          {t("reload")}
        </button>
      </div>
    </div>
  );
}

/** "N cards are waiting for Gemini data": shown whenever pending cards exist, key or not. */
function PendingHint({ count }: { count: number }) {
  const lang = useLang();
  const t = useT(reviewStrings);
  return (
    <div class="notice notice-warn rv-pending">
      <IconWarning />
      <p>
        {t(`pending.${plural(lang, count)}`, { n: count })}{" "}
        <a href={href({ page: "settings" })}>{t("pending.link")}</a>
      </p>
    </div>
  );
}

export function Start({
  ready,
  error,
  cards,
  sets,
  filter,
  now,
  onFilter,
  onStart,
}: {
  ready: boolean;
  error: Error | null;
  cards: Card[];
  sets: CardSet[];
  filter: ReviewFilter;
  now: number;
  onFilter: (f: ReviewFilter) => void;
  onStart: () => void;
}) {
  const lang = useLang();
  const t = useT(reviewStrings);

  const live = useMemo(() => cards.filter((c) => c.deletedAt === null), [cards]);
  const pending = useMemo(() => live.filter((c) => c.status === "pending").length, [live]);

  const options = useMemo(() => {
    const due = (f: ReviewFilter) => buildQueue(live, f, now).length;
    const tags = [...new Set(live.flatMap(cardTags))].sort();
    const list: { key: string; label: string }[] = [{ key: "all", label: t("filter.all", { n: due({ kind: "all" }) }) }];
    for (const s of sets.filter((x) => x.deletedAt === null)) {
      list.push({ key: `set:${s.id}`, label: t("filter.set", { name: s.name, n: due({ kind: "set", setId: s.id }) }) });
    }
    for (const tag of tags) list.push({ key: `tag:${tag}`, label: t("filter.tag", { name: tag, n: due({ kind: "tag", tag }) }) });
    // A filter from the URL that matches no live set or tag: label it by name, never by raw id.
    const cur = filterKey(filter);
    if (!list.some((o) => o.key === cur)) {
      const n = due(filter);
      list.push({
        key: cur,
        label: filter.kind === "tag" ? t("filter.tag", { name: filter.tag, n }) : t("filter.missingSet", { n }),
      });
    }
    return list;
  }, [live, sets, filter, now, t]);

  const count = ready ? buildQueue(live, filter, now).length : 0;
  useRevealKey(onStart, ready && count > 0);

  let body;
  if (!ready) {
    body = error ? <LoadError /> : <Loading />;
  } else if (live.length === 0) {
    body = (
      <div class="state state-empty">
        <div class="state-icon" aria-hidden="true">
          <IconInbox size={28} />
        </div>
        <p class="state-title">{t("empty.title")}</p>
        <p class="state-text">{t("empty.text")}</p>
        <div class="state-actions">
          <a class="btn" href={href({ page: "add" })}>
            <IconAdd />
            {t("empty.add")}
          </a>
        </div>
      </div>
    );
  } else {
    body = (
      <div class="stack-lg">
        <label class="field">
          <span class="field-label">{t("filter.label")}</span>
          <select class="select" value={filterKey(filter)} onChange={(e) => onFilter(parseKey(e.currentTarget.value))}>
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {count > 0 ? (
          <p class="rv-due" role="status">
            <span class="rv-due-n">{new Intl.NumberFormat(localeOf(lang)).format(count)}</span>
            <span class="rv-due-label">{t(`due.label.${plural(lang, count)}`)}</span>
          </p>
        ) : (
          <p class="rv-none" role="status">
            <IconCheck />
            <span>{t("due.none")}</span>
          </p>
        )}
        <button
          type="button"
          class="btn-primary btn-lg btn-block"
          disabled={count === 0}
          aria-keyshortcuts="Enter"
          onClick={onStart}
        >
          {t("start")}
          <kbd class="kbd-hint" aria-hidden="true">
            Enter
          </kbd>
        </button>
      </div>
    );
  }

  return (
    <div class="rv-start stack-lg">
      <h1>{t("title")}</h1>
      {ready && pending > 0 ? <PendingHint count={pending} /> : null}
      {ready && error ? (
        <div class="notice notice-error" role="alert">
          <IconAlert />
          <p>{t("error.stale")}</p>
        </div>
      ) : null}
      <section class="surface surface-raised rv-start-card">{body}</section>
    </div>
  );
}
