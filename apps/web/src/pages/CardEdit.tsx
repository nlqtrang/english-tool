import {
  deleteCard,
  setCardSets,
  setProductive,
  updateCardData,
  type CardDataPatch,
  type LookupResult,
  type Register,
} from "@english-tool/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { href } from "../router";
import { useApp, useData } from "../state/app";
import { showToast } from "../ui/Toast";
import "./cards.css";

const REGISTERS: { value: Register; label: string }[] = [
  { value: "common", label: "🗣 Thông dụng" },
  { value: "formal", label: "📝 Trang trọng" },
  { value: "academic", label: "🎓 Học thuật" },
  { value: "unclassified", label: "· Chưa phân loại" },
];

function isRegister(v: string): v is Register {
  return REGISTERS.some((r) => r.value === v);
}

interface Form {
  meaningVi: string;
  definitionEn: string;
  contextMeaningVi: string;
  contextDefinitionEn: string;
  ipa: string;
  partOfSpeech: string;
  register: Register;
}

function toForm(d: LookupResult): Form {
  return {
    meaningVi: d.meaningVi,
    definitionEn: d.definitionEn,
    contextMeaningVi: d.contextMeaningVi,
    contextDefinitionEn: d.contextDefinitionEn,
    ipa: d.ipa ?? "",
    partOfSpeech: d.partOfSpeech ?? "",
    register: d.register,
  };
}

/** Only the fields that actually changed — never a key with an undefined value. */
function buildPatch(d: LookupResult, f: Form): CardDataPatch {
  const patch: CardDataPatch = {};
  if (f.meaningVi !== d.meaningVi) patch.meaningVi = f.meaningVi;
  if (f.definitionEn !== d.definitionEn) patch.definitionEn = f.definitionEn;
  if (f.contextMeaningVi !== d.contextMeaningVi) patch.contextMeaningVi = f.contextMeaningVi;
  if (f.contextDefinitionEn !== d.contextDefinitionEn) patch.contextDefinitionEn = f.contextDefinitionEn;
  if (f.ipa.trim() !== (d.ipa ?? "")) patch.ipa = f.ipa.trim() === "" ? null : f.ipa.trim();
  if (f.partOfSpeech.trim() !== (d.partOfSpeech ?? "")) {
    patch.partOfSpeech = f.partOfSpeech.trim() === "" ? null : f.partOfSpeech.trim();
  }
  if (f.register !== d.register) patch.register = f.register;
  return patch;
}

export function CardEdit({ id }: { id: string }) {
  const app = useApp();
  const data = useData();
  const firstData = useRef(data);
  const ready = data !== firstData.current;
  const card = data.cards.find((c) => c.id === id && c.deletedAt === null) ?? null;
  const [form, setForm] = useState<Form | null>(null);
  const [formFor, setFormFor] = useState<string | null>(null);
  // The data the form was seeded from. Save diffs against it, not the live card, so a field
  // a sync changed meanwhile is not written back with its old value.
  const [seed, setSeed] = useState<LookupResult | null>(null);

  const reseed = (d: LookupResult) => {
    setSeed(d);
    setForm(toForm(d));
  };

  useEffect(() => {
    if (card?.data && formFor !== card.id) {
      reseed(card.data);
      setFormFor(card.id);
    }
  }, [card, formFor]);

  const goBackGone = () => {
    showToast("Thẻ này đã bị xoá");
    window.location.hash = href({ page: "cards" });
  };

  const handleError = (e: unknown) => {
    if (e instanceof Error && e.message.startsWith("card not found")) goBackGone();
    else showToast("Không thực hiện được, thử lại sau");
  };

  const save = async () => {
    if (!card?.data || !form || !seed || card.status === "pending") return;
    const patch = buildPatch(seed, form);
    if (Object.keys(patch).length === 0) {
      showToast("Không có thay đổi");
      return;
    }
    try {
      const updated = await updateCardData(app.repo, card.id, patch, app.now());
      if (updated.data) reseed(updated.data);
      app.changed();
      showToast("Đã lưu ✓");
    } catch (e) {
      handleError(e);
    }
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const remove = async () => {
    if (!card || !window.confirm(`Xoá thẻ "${card.headword}"?`)) return;
    try {
      await deleteCard(app.repo, card.id, app.now());
      app.changed();
      showToast("Đã xoá thẻ");
      window.location.hash = href({ page: "cards" });
    } catch (e) {
      handleError(e);
    }
  };

  const toggleProductive = async (on: boolean) => {
    if (!card) return;
    try {
      await setProductive(app.repo, card.id, on, app.now());
      app.changed();
    } catch (e) {
      handleError(e);
    }
  };

  const toggleSet = async (setId: string, on: boolean) => {
    if (!card) return;
    const next = on ? [...card.setIds, setId] : card.setIds.filter((s) => s !== setId);
    try {
      await setCardSets(app.repo, card.id, next, app.now());
      app.changed();
    } catch (e) {
      handleError(e);
    }
  };

  if (!ready) return <h1>Sửa thẻ</h1>;
  if (!card) {
    return (
      <div>
        <h1>Sửa thẻ</h1>
        <p class="muted">Không tìm thấy thẻ (có thể đã bị xoá).</p>
        <a class="btn" href={href({ page: "cards" })}>Về danh sách thẻ</a>
      </div>
    );
  }

  const sets = data.sets.filter((s) => s.deletedAt === null);
  const pending = card.status === "pending";
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));

  return (
    <div>
      <p><a href={href({ page: "cards" })}>← Danh sách thẻ</a></p>
      <h1>{card.headword}</h1>

      {pending ? (
        <p class="notice">Đang chờ tra nghĩa. Thẻ sẽ được điền tự động khi tra cứu được; bạn chỉ có thể xoá thẻ lúc này.</p>
      ) : form ? (
        <form
          class="card-section form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Nghĩa tiếng Việt
            <textarea value={form.meaningVi} onInput={(e) => set("meaningVi", e.currentTarget.value)} />
          </label>
          <label>
            Định nghĩa tiếng Anh
            <textarea value={form.definitionEn} onInput={(e) => set("definitionEn", e.currentTarget.value)} />
          </label>
          <label>
            Nghĩa trong câu
            <textarea value={form.contextMeaningVi} onInput={(e) => set("contextMeaningVi", e.currentTarget.value)} />
          </label>
          <label>
            Định nghĩa trong câu (EN)
            <textarea
              value={form.contextDefinitionEn}
              onInput={(e) => set("contextDefinitionEn", e.currentTarget.value)}
            />
          </label>
          <label>
            Phiên âm
            <input type="text" value={form.ipa} onInput={(e) => set("ipa", e.currentTarget.value)} />
          </label>
          <label>
            Từ loại
            <input type="text" value={form.partOfSpeech} onInput={(e) => set("partOfSpeech", e.currentTarget.value)} />
          </label>
          <label>
            Văn phong
            <select
              value={form.register}
              onChange={(e) => {
                const v = e.currentTarget.value;
                if (isRegister(v)) set("register", v);
              }}
            >
              {REGISTERS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </label>
          <div class="row">
            <button type="submit" class="primary">Lưu (Ctrl+S)</button>
          </div>
        </form>
      ) : null}

      {!pending ? (
        <section class="card-section">
          <label class="check-row">
            <input
              type="checkbox"
              checked={card.productive}
              onChange={(e) => void toggleProductive(e.currentTarget.checked)}
            />
            Muốn dùng được từ này
          </label>
        </section>
      ) : null}

      {!pending && sets.length > 0 ? (
        <section class="card-section">
          <h2>Bộ thẻ</h2>
          {sets.map((s) => (
            <label key={s.id} class="check-row">
              <input
                type="checkbox"
                checked={card.setIds.includes(s.id)}
                onChange={(e) => void toggleSet(s.id, e.currentTarget.checked)}
              />
              {s.name}
            </label>
          ))}
        </section>
      ) : null}

      <section class="card-section">
        <h2>Ngữ cảnh</h2>
        {card.contexts.length === 0 ? <p class="muted">Không có.</p> : null}
        <ul class="ctx-list">
          {card.contexts.map((c, i) => (
            <li key={`${i}-${c.seenAt}`}>
              {c.sentence}
              {c.sourceTitle ? <span class="muted"> — {c.sourceTitle}</span> : null}
            </li>
          ))}
        </ul>
      </section>

      <div class="row">
        <button type="button" class="danger" onClick={() => void remove()}>Xoá thẻ</button>
      </div>
    </div>
  );
}
