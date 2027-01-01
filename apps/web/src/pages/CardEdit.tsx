import {
  deleteCard,
  setCardSets,
  setProductive,
  updateCardData,
  type CardDataPatch,
  type LookupResult,
  type Register,
} from "@english-tool/core";
import {
  IconAlert,
  IconChevronLeft,
  IconDelete,
  IconInbox,
  IconWarning,
  REGISTER_ICON,
  sharedStrings,
  useT,
} from "@english-tool/ui";
import { useEffect, useRef, useState } from "preact/hooks";
import { href } from "../router";
import { useApp, useData } from "../state/app";
import { Field, useSourceLabel } from "../ui/Field";
import { useShortcuts } from "../ui/shortcuts";
import { showToast } from "../ui/Toast";
import { cardsStrings } from "./cards-strings";
import { RETURN_TO_KEY } from "./review/session";
import "./cards.css";

const REGISTERS: Register[] = ["common", "formal", "academic", "unclassified"];

function isRegister(v: string): v is Register {
  return REGISTERS.some((r) => r === v);
}

/** The hash route the Review page wants the user back at ("#/..." only), or null. Always clears the key. */
function takeReturnTo(): string | null {
  try {
    const v = window.sessionStorage.getItem(RETURN_TO_KEY);
    window.sessionStorage.removeItem(RETURN_TO_KEY);
    return v !== null && v.startsWith("#/") ? v : null;
  } catch {
    return null;
  }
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
  const t = useT(cardsStrings);
  const shared = useT(sharedStrings);
  const sourceLabel = useSourceLabel();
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

  // A return-to left by the Review page must not outlive this page (it would misroute a later edit).
  useEffect(
    () => () => {
      try {
        window.sessionStorage.removeItem(RETURN_TO_KEY);
      } catch {
        // sessionStorage unavailable: nothing to clear.
      }
    },
    [],
  );

  /** Back to where the user came from: the Review route if it left one, else the cards list. */
  const leave = () => {
    window.location.hash = takeReturnTo() ?? href({ page: "cards" });
  };

  const goBackGone = () => {
    showToast(t("edit.gone"), "error");
    leave();
  };

  const handleError = (e: unknown) => {
    if (e instanceof Error && e.message.startsWith("card not found")) goBackGone();
    else showToast(t("edit.failed"), "error");
  };

  const save = async () => {
    if (!card?.data || !form || !seed || card.status === "pending") return;
    const patch = buildPatch(seed, form);
    if (Object.keys(patch).length === 0) {
      showToast(t("edit.noChanges"));
      return;
    }
    try {
      const updated = await updateCardData(app.repo, card.id, patch, app.now());
      if (updated.data) reseed(updated.data);
      app.changed();
      showToast(t("edit.saved"), "ok");
      // Stay on the page unless the Review page sent the user here; then return there.
      const back = takeReturnTo();
      if (back) window.location.hash = back;
    } catch (e) {
      handleError(e);
    }
  };

  const remove = async () => {
    if (!card || !window.confirm(t("edit.confirmDelete", { word: card.headword }))) return;
    try {
      await deleteCard(app.repo, card.id, app.now());
      app.changed();
      showToast(t("edit.deleted"), "ok");
      leave();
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
        if (!e.repeat) void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Single keys are ignored while typing in a field (useShortcuts), so they never eat text.
  useShortcuts({
    d: () => void remove(),
    D: () => void remove(),
    Delete: () => void remove(),
    Escape: leave,
  });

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

  const backLink = (
    <a class="ce-back" href={href({ page: "cards" })} onClick={(e) => {
      e.preventDefault();
      leave();
    }}>
      <IconChevronLeft />
      {t("edit.back")}
    </a>
  );

  if (!data.ready) {
    return (
      <div class="ce">
        {backLink}
        {data.error ? (
          <div class="state state-error" role="alert">
            <span class="state-icon"><IconAlert /></span>
            <p class="state-title">{t("edit.errorTitle")}</p>
            <div class="state-actions">
              <button type="button" class="btn-primary" onClick={() => app.changed()}>{t("list.retry")}</button>
            </div>
          </div>
        ) : (
          <div class="state state-loading" role="status">
            <span class="spinner" aria-hidden="true" />
            <p class="state-text">{t("edit.loading")}</p>
          </div>
        )}
      </div>
    );
  }
  if (!card) {
    return (
      <div class="ce">
        {backLink}
        <div class="state state-empty">
          <span class="state-icon"><IconInbox /></span>
          <p class="state-title">{t("edit.notFoundTitle")}</p>
          <p class="state-text">{t("edit.notFoundText")}</p>
          <div class="state-actions">
            <a class="btn" href={href({ page: "cards" })}>{t("edit.toCards")}</a>
          </div>
        </div>
      </div>
    );
  }

  const sets = data.sets.filter((s) => s.deletedAt === null);
  const pending = card.status === "pending";
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));
  const extras = card.data?.extras;
  const hasExtras = extras !== undefined && (extras.prepositions.length + extras.wordFamily.length + extras.singleVerbs.length > 0);

  return (
    <div class="ce">
      {backLink}
      <div class="page-head">
        <h1 class="ce-title">{card.headword}</h1>
        <p class="ce-hints kbd-hint text-sm muted">
          {t("edit.hintLead")}:
          {!pending ? <span><kbd>Ctrl</kbd>+<kbd>S</kbd> {t("edit.hintSave")}</span> : null}
          <span><kbd>D</kbd> {t("edit.hintDelete")}</span>
          <span><kbd>Esc</kbd> {t("edit.hintBack")}</span>
        </p>
      </div>
      {data.error ? (
        <div class="notice notice-warn" role="alert">
          <IconAlert />
          <span>{t("edit.errorBanner")}</span>
        </div>
      ) : null}

      {pending ? (
        <div class="notice notice-warn">
          <IconWarning />
          <span>
            {t("edit.pending")}{" "}
            {data.geminiKey === null ? <a href={href({ page: "settings" })}>{t("edit.pendingKey")}</a> : null}
          </span>
        </div>
      ) : form ? (
        <form
          class="surface ce-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label class="field">
            <span class="field-label">{t("edit.meaningVi")}</span>
            <textarea value={form.meaningVi} onInput={(e) => set("meaningVi", e.currentTarget.value)} />
          </label>
          <label class="field">
            <span class="field-label">{t("edit.definitionEn")}</span>
            <textarea value={form.definitionEn} onInput={(e) => set("definitionEn", e.currentTarget.value)} />
          </label>
          <label class="field">
            <span class="field-label">{t("edit.contextMeaningVi")}</span>
            <textarea value={form.contextMeaningVi} onInput={(e) => set("contextMeaningVi", e.currentTarget.value)} />
          </label>
          <label class="field">
            <span class="field-label">{t("edit.contextDefinitionEn")}</span>
            <textarea
              value={form.contextDefinitionEn}
              onInput={(e) => set("contextDefinitionEn", e.currentTarget.value)}
            />
          </label>
          <div class="ce-pair">
            <label class="field">
              <span class="field-label">{t("edit.ipa")}</span>
              <input type="text" value={form.ipa} onInput={(e) => set("ipa", e.currentTarget.value)} />
            </label>
            <label class="field">
              <span class="field-label">{t("edit.partOfSpeech")}</span>
              <input type="text" value={form.partOfSpeech} onInput={(e) => set("partOfSpeech", e.currentTarget.value)} />
            </label>
          </div>
          <label class="field">
            <span class="field-label">{t("edit.register")}</span>
            <select
              value={form.register}
              onChange={(e) => {
                const v = e.currentTarget.value;
                if (isRegister(v)) set("register", v);
              }}
            >
              {REGISTERS.map((r) => (
                <option key={r} value={r}>{`${REGISTER_ICON[r]} ${shared(`register.${r}`)}`}</option>
              ))}
            </select>
          </label>
          <div class="ce-actions">
            <button type="submit" class="btn-primary">
              {t("edit.save")} <kbd class="kbd-hint">Ctrl+S</kbd>
            </button>
            <button type="button" onClick={leave}>
              {t("edit.cancel")} <kbd class="kbd-hint">Esc</kbd>
            </button>
          </div>
        </form>
      ) : null}

      {!pending ? (
        <section class="surface ce-section">
          <div class="ce-section-head">
            <h2>{t("edit.extras")}</h2>
            <span class="chip">{t("edit.extrasReadOnly")}</span>
          </div>
          {hasExtras ? (
            <div class="ce-extras">
              <Field id="prepositions" card={card} />
              <Field id="wordFamily" card={card} />
              <Field id="singleVerbs" card={card} />
            </div>
          ) : (
            <p class="muted">{t("edit.extrasNone")}</p>
          )}
        </section>
      ) : null}

      {!pending ? (
        <section class="surface ce-section">
          <label class="ce-check">
            <input
              type="checkbox"
              checked={card.productive}
              onChange={(e) => void toggleProductive(e.currentTarget.checked)}
            />
            <span>
              {t("edit.productive")}
              <span class="ce-check-hint">{t("edit.productiveHint")}</span>
            </span>
          </label>
        </section>
      ) : null}

      {!pending ? (
        <section class="surface ce-section">
          <h2>{t("edit.sets")}</h2>
          {sets.length === 0 ? <p class="muted">{t("edit.noSets")}</p> : null}
          {sets.map((s) => (
            <label key={s.id} class="ce-check">
              <input
                type="checkbox"
                checked={card.setIds.includes(s.id)}
                onChange={(e) => void toggleSet(s.id, e.currentTarget.checked)}
              />
              <span>{s.name}</span>
            </label>
          ))}
        </section>
      ) : null}

      <section class="surface ce-section">
        <h2>{t("edit.contexts")}</h2>
        {card.contexts.length === 0 ? <p class="muted">{t("edit.noContexts")}</p> : null}
        <ul class="ce-ctx">
          {card.contexts.map((c, i) => (
            <li key={`${i}-${c.seenAt}`}>
              <span>{c.sentence}</span>
              {sourceLabel(c) ? <span class="muted text-sm"> — {sourceLabel(c)}</span> : null}
            </li>
          ))}
        </ul>
      </section>

      <div class="ce-danger">
        <button type="button" class="btn-danger" onClick={() => void remove()}>
          <IconDelete />
          {t("edit.delete")} <kbd class="kbd-hint">D</kbd>
        </button>
      </div>
    </div>
  );
}
