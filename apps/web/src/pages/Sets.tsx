import { createSet, deleteSet, renameSet, type CardSet } from "@english-tool/core";
import { useRef, useState } from "preact/hooks";
import { href } from "../router";
import { useApp, useData } from "../state/app";
import { showToast } from "../ui/Toast";
import { useShortcuts } from "../ui/shortcuts";
import "./cards.css";

export function Sets() {
  const app = useApp();
  const data = useData();
  const firstData = useRef(data);
  const ready = data !== firstData.current;
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const newRef = useRef<HTMLInputElement>(null);

  useShortcuts({
    n: () => newRef.current?.focus(),
    N: () => newRef.current?.focus(),
  });

  const sets = data.sets.filter((s) => s.deletedAt === null).sort((a, b) => a.createdAt - b.createdAt);
  const activeId = sets.some((s) => s.id === data.settings.activeSetId) ? data.settings.activeSetId : null;
  const countOf = (s: CardSet) => data.cards.filter((c) => c.deletedAt === null && c.setIds.includes(s.id)).length;

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
      app.changed();
    } catch {
      showToast("Không thực hiện được, thử lại sau");
    }
  };

  const create = (e: Event) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    void run(async () => {
      await createSet(app.repo, n, app.now());
      setName("");
      showToast("Đã lưu ✓");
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
      showToast("Đã lưu ✓");
    });
  };

  const remove = (s: CardSet) => {
    if (!window.confirm(`Xoá bộ "${s.name}"? Các thẻ vẫn được giữ lại.`)) return;
    void run(async () => {
      await deleteSet(app.repo, s.id, app.now());
      showToast("Đã xoá bộ");
    });
  };

  const setActive = (id: string | null) =>
    void run(async () => {
      const settings = await app.repo.getSettings();
      await app.repo.putSettings({ ...settings, activeSetId: id });
    });

  if (!ready) return <h1>Bộ thẻ</h1>;

  return (
    <div>
      <h1>Bộ thẻ</h1>
      <form class="new-set" onSubmit={create}>
        <input
          ref={newRef}
          type="text"
          placeholder="Tên bộ mới (N)"
          aria-label="Tên bộ mới"
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button type="submit" class="primary" disabled={!name.trim()}>Tạo</button>
      </form>
      <div class="row" style={{ marginBottom: "12px" }}>
        <label class="radio">
          <input type="radio" name="active-set" checked={activeId === null} onChange={() => setActive(null)} />
          Không dùng bộ nào
        </label>
      </div>
      {sets.length === 0 ? <p class="muted">Chưa có bộ thẻ nào.</p> : null}
      <ul class="set-list">
        {sets.map((s) => (
          <li key={s.id} class="card-section set-row">
            {editing?.id === s.id ? (
              <>
                <input
                  type="text"
                  aria-label="Tên bộ"
                  value={editing.name}
                  autoFocus
                  onInput={(e) => setEditing({ id: s.id, name: e.currentTarget.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveRename();
                    if (e.key === "Escape") setEditing(null);
                  }}
                />
                <button type="button" class="primary" onClick={saveRename}>Lưu</button>
                <button type="button" onClick={() => setEditing(null)}>Huỷ</button>
              </>
            ) : (
              <>
                <span class="set-name">
                  {s.name} <span class="muted">({countOf(s)} thẻ)</span>
                </span>
                <label class="radio">
                  <input type="radio" name="active-set" checked={activeId === s.id} onChange={() => setActive(s.id)} />
                  Bộ đang dùng
                </label>
                <a class="btn" href={href({ page: "review", filter: { kind: "set", setId: s.id } })}>Ôn bộ này</a>
                <button type="button" onClick={() => setEditing({ id: s.id, name: s.name })}>Đổi tên</button>
                <button type="button" class="danger" onClick={() => remove(s)}>Xoá</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
