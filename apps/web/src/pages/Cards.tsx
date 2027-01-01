import { cardTags, type Card, type Register } from "@english-tool/core";
import {
  IconAdd,
  IconAlert,
  IconChevronRight,
  IconInbox,
  IconSearch,
  localeOf,
  sharedStrings,
  useLang,
  useT,
  type Params,
} from "@english-tool/ui";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { href } from "../router";
import { useApp, useData } from "../state/app";
import { useShortcuts } from "../ui/shortcuts";
import { cardsStrings, type CardsKey } from "./cards-strings";
import "./cards.css";

const REGISTER_ICON: Record<Register, string> = { common: "🗣", formal: "📝", academic: "🎓", unclassified: "·" };

function isInteractive(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && t.closest("button, a, input, textarea, select, [contenteditable]") !== null;
}

type T = (key: CardsKey, params?: Params) => string;
type RegisterName = (register: Register) => string;

function asRegister(v: string): Register {
  return v === "common" || v === "formal" || v === "academic" ? v : "unclassified";
}

/** A readable label for an automatic tag ("source:manual", "register:formal", "saved:2027-01"...). */
function tagLabel(tag: string, t: T, registerName: RegisterName, locale: string): string {
  const sep = tag.indexOf(":");
  const kind = tag.slice(0, sep);
  const value = tag.slice(sep + 1);
  if (kind === "source") {
    if (value === "manual") return t("tag.source.manual");
    if (value === "pdf") return t("tag.source.pdf");
    if (value === "unknown") return t("tag.source.unknown");
    return t("tag.source.site", { host: value });
  }
  if (kind === "register") return t("tag.register", { name: registerName(asRegister(value)) });
  if (kind === "kind") {
    if (value === "word") return t("tag.kind.word");
    if (value === "phrase") return t("tag.kind.phrase");
    if (value === "sentence") return t("tag.kind.sentence");
    return tag;
  }
  if (kind === "saved") {
    const [y, m] = value.split("-").map(Number);
    if (y === undefined || m === undefined || Number.isNaN(y) || Number.isNaN(m)) return tag;
    const month = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(new Date(y, m - 1, 1));
    return t("tag.saved", { month });
  }
  return tag;
}

export function Cards() {
  const app = useApp();
  const data = useData();
  const lang = useLang();
  const t = useT(cardsStrings);
  const shared = useT(sharedStrings);
  const locale = localeOf(lang);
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
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }), [locale]);
  const registerName: RegisterName = (r) => shared(`register.${r}`);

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
  const filtered = query.trim() !== "" || setFilter !== "" || tagFilter !== "";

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
    document.querySelector('.cl-row[data-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const clearFilters = () => {
    setQuery("");
    setSetFilter("");
    setTagFilter("");
    setSelected(0);
  };

  if (!data.ready) {
    return (
      <div class="cl">
        <div class="page-head"><h1>{t("list.title")}</h1></div>
        {data.error ? (
          <div class="state state-error" role="alert">
            <span class="state-icon"><IconAlert /></span>
            <p class="state-title">{t("list.errorTitle")}</p>
            <p class="state-text">{t("list.errorText")}</p>
            <div class="state-actions">
              <button type="button" class="btn-primary" onClick={() => app.changed()}>{t("list.retry")}</button>
            </div>
          </div>
        ) : (
          <div class="state state-loading" role="status">
            <span class="spinner" aria-hidden="true" />
            <p class="state-text">{t("list.loading")}</p>
          </div>
        )}
      </div>
    );
  }

  const now = app.now();

  return (
    <div class="cl">
      <div class="page-head">
        <h1>{t("list.title")}</h1>
        <span class="chip" aria-live="polite">{t("list.count", { shown: count, total: live.length })}</span>
      </div>
      {data.error ? (
        <div class="notice notice-warn" role="alert">
          <IconAlert />
          <span>{t("list.errorBanner")}</span>
        </div>
      ) : null}
      {live.length > 0 ? (
        <div class="cl-toolbar">
          <div class="cl-search">
            <IconSearch />
            <input
              ref={searchRef}
              type="search"
              placeholder={t("list.search")}
              aria-label={t("list.searchAria")}
              value={query}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setSelected(0);
              }}
            />
            <kbd class="kbd-hint" aria-hidden="true">/</kbd>
          </div>
          <select
            aria-label={t("list.filterSet")}
            value={setFilter}
            onChange={(e) => {
              setSetFilter(e.currentTarget.value);
              setSelected(0);
            }}
          >
            <option value="">{t("list.allSets")}</option>
            {liveSets.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            aria-label={t("list.filterTag")}
            value={tagFilter}
            onChange={(e) => {
              setTagFilter(e.currentTarget.value);
              setSelected(0);
            }}
          >
            <option value="">{t("list.allTags")}</option>
            {allTags.map((tg) => (
              <option key={tg} value={tg}>{tagLabel(tg, t, registerName, locale)}</option>
            ))}
          </select>
        </div>
      ) : null}
      {live.length === 0 ? (
        <div class="state state-empty">
          <span class="state-icon"><IconInbox /></span>
          <p class="state-title">{t("list.emptyTitle")}</p>
          <p class="state-text">{t("list.emptyText")}</p>
          <div class="state-actions">
            <a class="btn btn-primary" href={href({ page: "add" })}>
              <IconAdd />
              {t("list.emptyAction")}
            </a>
          </div>
        </div>
      ) : count === 0 ? (
        <div class="state state-empty">
          <span class="state-icon"><IconSearch /></span>
          <p class="state-title">{t("list.noMatchTitle")}</p>
          <p class="state-text">{t("list.noMatchText")}</p>
          {filtered ? (
            <div class="state-actions">
              <button type="button" onClick={clearFilters}>{t("list.clearFilters")}</button>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <ul class="cl-list">
            {shown.map((c, i) => (
              <CardRow
                key={c.id}
                card={c}
                selected={i === index}
                due={c.schedules.recognition.due <= now}
                dateText={dateFormat.format(new Date(c.schedules.recognition.due))}
                t={t}
                registerName={registerName}
              />
            ))}
          </ul>
          <p class="cl-hints kbd-hint text-sm muted">
            <span><kbd>J</kbd> <kbd>K</kbd> {t("list.hintMove")}</span>
            <span><kbd>Enter</kbd> {t("list.hintOpen")}</span>
            <span><kbd>/</kbd> {t("list.hintSearch")}</span>
          </p>
        </>
      )}
    </div>
  );
}

function CardRow({
  card,
  selected,
  due,
  dateText,
  t,
  registerName,
}: {
  card: Card;
  selected: boolean;
  due: boolean;
  dateText: string;
  t: T;
  registerName: RegisterName;
}) {
  const reg = card.data?.register;
  return (
    <li>
      <a class="cl-row" href={href({ page: "card", id: card.id })} data-selected={selected ? "true" : "false"}>
        <span class="cl-main">
          {reg && reg !== "unclassified" ? (
            <span class={`reg-mark reg-${reg}`} title={registerName(reg)}>
              <span aria-hidden="true">{REGISTER_ICON[reg]}</span>
              <span class="sr-only">{registerName(reg)}</span>
            </span>
          ) : null}
          <span class="cl-hw">{card.headword}</span>
          {card.data?.partOfSpeech ? <span class="tag">{card.data.partOfSpeech}</span> : null}
        </span>
        <span class="cl-meta">
          {card.status === "pending" ? (
            <span class="chip chip-warn">{t("list.pending")}</span>
          ) : due ? (
            <span class="chip chip-accent">{t("list.dueNow")}</span>
          ) : (
            <span class="text-sm muted">{t("list.due", { date: dateText })}</span>
          )}
          <IconChevronRight class="cl-chev" />
        </span>
        {card.data?.meaningVi ? <span class="cl-mean">{card.data.meaningVi}</span> : null}
      </a>
    </li>
  );
}
