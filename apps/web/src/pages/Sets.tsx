import { createSet, deleteSet, renameSet, type CardSet } from "@english-tool/core";
import { IconAlert, IconDelete, IconEdit, IconInbox, IconReview, useT } from "@english-tool/ui";
import { useEffect, useRef, useState } from "preact/hooks";
import { href } from "../router";
import { useApp, useData } from "../state/app";
import { showToast } from "../ui/Toast";
import { REPEATABLE_NAV_KEYS, useShortcuts } from "../ui/shortcuts";
import { setsStrings } from "./sets-strings";
import "./sets.css";

export function Sets() {
  const app = useApp();
  const data = useData();
  const t = useT(setsStrings);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [selected, setSelected] = useState(0);
  const newRef = useRef<HTMLInputElement>(null);
  const renameRef = useRef<HTMLInputElement>(null);
  const editingId = editing?.id ?? null;
  // A rename field appears on demand; autofocus only works on page load, so focus it here.
  useEffect(() => {
    if (editingId !== null) renameRef.current?.select();
  }, [editingId]);

  const sets = data.sets.filter((s) => s.deletedAt === null).sort((a, b) => a.createdAt - b.createdAt);
  const activeId = sets.some((s) => s.id === data.settings.activeSetId) ? data.settings.activeSetId : null;
  const countOf = (s: CardSet) => data.cards.filter((c) => c.deletedAt === null && c.setIds.includes(s.id)).length;
  const index = sets.length === 0 ? -1 : Math.min(selected, sets.length - 1);

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
      app.changed();
    } catch {
      showToast(t("failed"), "error");
    }
  };

  const create = (e: Event) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    void run(async () => {
      await createSet(app.repo, n, app.now());
      setName("");
      showToast(t("created"), "ok");
    });
  };

  const saveRename = () => {
    if (!editing) return;
    const n = editing.name.trim();
    const id = editing.id;
    setEditing(null);
    if (!n) return;
    void run(async () => {
      await renameSet(app.repo, id, n, app.now());
      showToast(t("renamed"), "ok");
    });
  };

  const remove = (s: CardSet) => {
    if (!window.confirm(t("confirmDelete", { name: s.name }))) return;
    void run(async () => {
      await deleteSet(app.repo, s.id, app.now());
      showToast(t("deleted"), "ok");
    });
  };

  const setActive = (id: string | null) => {
    void (async () => {
      try {
        await app.updateSettings({ activeSetId: id });
      } catch {
        showToast(t("failed"), "error");
      }
    })();
  };

  const move = (delta: number) => {
    if (sets.length === 0) return;
    setSelected(Math.max(0, Math.min(sets.length - 1, index + delta)));
  };
  const renameCurrent = () => {
    const s = sets[index];
    if (s) setEditing({ id: s.id, name: s.name });
  };
  const removeCurrent = () => {
    const s = sets[index];
    if (s) remove(s);
  };

  // Single keys never fire while typing in a field (useShortcuts).
  useShortcuts(
    {
      n: () => newRef.current?.focus(),
      N: () => newRef.current?.focus(),
      j: () => move(1),
      J: () => move(1),
      k: () => move(-1),
      K: () => move(-1),
      r: renameCurrent,
      R: renameCurrent,
      d: removeCurrent,
      D: removeCurrent,
    },
    data.ready,
    REPEATABLE_NAV_KEYS,
  );

  if (!data.ready) {
    return (
      <div class="sets">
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
    <div class="sets">
      <div class="page-head">
        <h1>{t("title")}</h1>
        <span class="chip" aria-live="polite">{t("count", { n: sets.length })}</span>
      </div>
      {data.error ? (
        <div class="notice notice-warn" role="alert">
          <IconAlert />
          <span>{t("errorBanner")}</span>
        </div>
      ) : null}

      <form class="sets-new" onSubmit={create}>
        <input
          ref={newRef}
          type="text"
          placeholder={t("newPlaceholder")}
          aria-label={t("newLabel")}
          autoComplete="off"
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <kbd class="kbd-hint sets-new-key" aria-hidden="true">N</kbd>
        <button type="submit" class="btn-primary" disabled={!name.trim()}>{t("create")}</button>
      </form>

      {sets.length === 0 ? (
        <div class="state state-empty">
          <span class="state-icon"><IconInbox /></span>
          <p class="state-title">{t("emptyTitle")}</p>
          <p class="state-text">{t("emptyText")}</p>
        </div>
      ) : (
        <>
          <label class="sets-none surface">
            <input type="radio" name="active-set" checked={activeId === null} onChange={() => setActive(null)} />
            <span class="sets-none-text">
              <span class="sets-none-title">{t("noSet")}</span>
              <span class="text-sm muted">{t("noSetHint")}</span>
            </span>
          </label>
          <ul class="sets-list">
            {sets.map((s, i) => (
              <li
                key={s.id}
                class="surface sets-row"
                data-selected={i === index ? "true" : "false"}
                aria-current={activeId === s.id ? "true" : undefined}
              >
                {editing?.id === s.id ? (
                  <div class="sets-edit">
                    <input
                      ref={renameRef}
                      type="text"
                      aria-label={t("nameLabel")}
                      value={editing.name}
                      autoComplete="off"
                      onInput={(e) => setEditing({ id: s.id, name: e.currentTarget.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveRename();
                        if (e.key === "Escape") setEditing(null);
                      }}
                    />
                    <button type="button" class="btn-primary" onClick={saveRename}>{t("save")}</button>
                    <button type="button" onClick={() => setEditing(null)}>{t("cancel")}</button>
                  </div>
                ) : (
                  <>
                    <div class="sets-head">
                      <span class="sets-name">{s.name}</span>
                      <span class="chip">{t("cards", { n: countOf(s) })}</span>
                    </div>
                    <label class="sets-active">
                      <input type="radio" name="active-set" checked={activeId === s.id} onChange={() => setActive(s.id)} />
                      <span class="sets-active-text">
                        <span>{t("active")}</span>
                        <span class="text-sm muted">{t("activeHint")}</span>
                      </span>
                    </label>
                    <div class="sets-actions">
                      <a class="btn" href={href({ page: "review", filter: { kind: "set", setId: s.id } })}>
                        <IconReview />
                        {t("review")}
                      </a>
                      <button type="button" onClick={() => setEditing({ id: s.id, name: s.name })}>
                        <IconEdit />
                        {t("rename")}
                        {i === index ? <kbd class="kbd-hint" aria-hidden="true">R</kbd> : null}
                      </button>
                      <button type="button" class="btn-danger" onClick={() => remove(s)}>
                        <IconDelete />
                        {t("delete")}
                        {i === index ? <kbd class="kbd-hint" aria-hidden="true">D</kbd> : null}
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
          <p class="sets-hints kbd-hint text-sm muted">
            <span><kbd>N</kbd> {t("hintNew")}</span>
            <span><kbd>J</kbd> <kbd>K</kbd> {t("hintMove")}</span>
            <span><kbd>R</kbd> {t("hintRename")}</span>
            <span><kbd>D</kbd> {t("hintDelete")}</span>
          </p>
        </>
      )}
    </div>
  );
}
