import { useEffect, useRef, useState } from "preact/hooks";
import type { CardSet, Settings } from "@english-tool/core";
import { sharedStrings, useT } from "@english-tool/ui";
import { call } from "./call";
import type { UpdateSettings } from "./LookupSection";
import { optionsStrings } from "./strings";

function SetRow({ set, active, onActivate, onChanged }: { set: CardSet; active: boolean; onActivate: () => void; onChanged: () => void }) {
  const t = useT(optionsStrings);
  const ts = useT(sharedStrings);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(set.name);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  const rename = async () => {
    if (name.trim() && name.trim() !== set.name) await call({ type: "rename-set", id: set.id, name });
    setEditing(false);
    onChanged();
  };
  const remove = async () => {
    if (!confirm(t("sets.confirmDelete", { name: set.name }))) return;
    await call({ type: "delete-set", id: set.id });
    onChanged();
  };

  return (
    <li class="row set-row">
      {editing ? (
        <form
          class="row"
          style={{ flex: 1 }}
          onSubmit={(e) => {
            e.preventDefault();
            void rename();
          }}
        >
          <label class="sr-only" for={`rename-${set.id}`}>
            {t("sets.newName")}
          </label>
          <input
            id={`rename-${set.id}`}
            ref={input}
            class="input"
            style={{ flex: 1 }}
            maxLength={60}
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
          />
          <button class="btn btn-primary" type="submit">
            {ts("action.save")}
          </button>
        </form>
      ) : (
        <label class="row" style={{ flex: 1, cursor: "pointer" }}>
          <input type="radio" name="active-set" checked={active} onChange={onActivate} />
          <span>{set.name}</span>
          {active ? <span class="muted small">{t("sets.active")}</span> : null}
        </label>
      )}
      {editing ? null : (
        <span class="row">
          <button type="button" class="btn" onClick={() => setEditing(true)}>
            {t("sets.rename")}
          </button>
          <button type="button" class="btn btn-danger" onClick={() => void remove()}>
            {ts("action.delete")}
          </button>
        </span>
      )}
    </li>
  );
}

export function SetsSection({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  const t = useT(optionsStrings);
  const [sets, setSets] = useState<CardSet[]>([]);
  const [name, setName] = useState("");
  const reload = () => void call({ type: "list-sets" }).then(setSets);
  useEffect(reload, []);

  const create = async () => {
    if (!name.trim()) return;
    const set = await call({ type: "create-set", name });
    setName("");
    reload();
    if (settings.activeSetId === null) update({ activeSetId: set.id });
  };

  return (
    <section class="card stack" aria-labelledby="sec-sets">
      <h2 id="sec-sets">{t("sets.title")}</h2>
      <p class="muted">
        {t("sets.introPre")}
        <b>{t("sets.introBold")}</b>.
      </p>
      <ul class="set-list">
        <li class="row" style={{ padding: "6px 0" }}>
          <label class="row" style={{ cursor: "pointer" }}>
            <input type="radio" name="active-set" checked={settings.activeSetId === null} onChange={() => update({ activeSetId: null })} />
            <span>{t("sets.none")}</span>
          </label>
        </li>
        {sets.map((s) => (
          <SetRow
            key={s.id}
            set={s}
            active={settings.activeSetId === s.id}
            onActivate={() => update({ activeSetId: s.id })}
            onChanged={() => {
              reload();
              // A deleted active set is cleared in the background; re-read settings.
              void call({ type: "get-settings" }).then((fresh) => update(fresh));
            }}
          />
        ))}
      </ul>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label class="sr-only" for="new-set">
          {t("sets.newSetLabel")}
        </label>
        <input
          id="new-set"
          class="input"
          style={{ flex: "1 1 200px" }}
          maxLength={60}
          placeholder={t("sets.newSetLabel")}
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button class="btn" type="submit" disabled={!name.trim()}>
          {t("sets.create")}
        </button>
      </form>
    </section>
  );
}
