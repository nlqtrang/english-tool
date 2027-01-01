import type { JSX } from "preact";
import type { CaptureContext, Card, FieldId, LookupResult, Register, Synonym } from "@english-tool/core";
import { IconSpeak, REGISTER_ICON, sharedStrings, useT, type Params, type SharedKey } from "@english-tool/ui";
import { shellStrings } from "./strings";

type T = (key: SharedKey, params?: Params) => string;

function speakTts(text: string) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

export function speak(data: LookupResult): void {
  if (data.audioUrl && /^https:\/\//.test(data.audioUrl)) {
    new Audio(data.audioUrl).play().catch(() => speakTts(data.headword));
  } else {
    speakTts(data.headword);
  }
}

function isHttpUrl(url: string): boolean {
  try {
    const p = new URL(url).protocol;
    return p === "http:" || p === "https:";
  } catch {
    return false;
  }
}

/** Compact register marker for list items: the icon, with the name for assistive tech. */
function RegMark({ register, t }: { register: Register; t: T }) {
  const name = t(`register.${register}`);
  return (
    <span class={`reg-mark reg-${register}`} title={name}>
      <span aria-hidden="true">{REGISTER_ICON[register]}</span>
      <span class="sr-only">{name}</span>
    </span>
  );
}

function SynonymList({ items, t }: { items: Synonym[]; t: T }) {
  return (
    <ul class="f-list">
      {items.map((syn, i) => (
        <li key={`${i}:${syn.text}`} title={syn.definitionEn}>
          <RegMark register={syn.register} t={t} /> <strong>{syn.text}</strong>{" "}
          <span class="muted">{syn.meaningVi}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The source shown for a context. A context without a URL was typed in by hand: it reads
 * "Added manually" in the current language, whatever title is stored (cards saved before
 * Plan 3 hold the Vietnamese text).
 */
export function useSourceLabel(): (ctx: CaptureContext) => string {
  const t = useT(shellStrings);
  return (ctx) => (ctx.sourceUrl === "" ? t("source.manual") : ctx.sourceTitle);
}

/** Renders one field of a card. Strings are rendered as text only (never HTML). */
export function Field({ id, card }: { id: FieldId; card: Card }): JSX.Element | null {
  const t = useT(sharedStrings);
  const sourceLabel = useSourceLabel();
  const data = card.data;
  const ctx = card.contexts.at(-1);
  if (id === "headword") return <div class="f-headword">{data?.headword ?? card.headword}</div>;
  if (id === "contextSentence") {
    if (!ctx?.sentence) return null;
    const source = sourceLabel(ctx);
    return (
      <blockquote class="f-context">
        {ctx.sentence}
        {source ? (
          <cite>
            {isHttpUrl(ctx.sourceUrl) ? (
              <a href={ctx.sourceUrl} target="_blank" rel="noopener noreferrer">
                {source}
              </a>
            ) : (
              source
            )}
          </cite>
        ) : null}
      </blockquote>
    );
  }
  if (!data) return null;
  const extras = data.extras;
  switch (id) {
    case "partOfSpeech":
      return data.partOfSpeech ? <span class="tag f-pos">{data.partOfSpeech}</span> : null;
    case "ipa":
      return (
        <span class="f-ipa">
          {data.ipa ? <span>{data.ipa}</span> : null}
          {data.kind !== "sentence" ? (
            <button type="button" class="icon-btn" aria-label={t("speak")} title={t("speak")} onClick={() => speak(data)}>
              <IconSpeak />
            </button>
          ) : null}
        </span>
      );
    case "register":
      return data.register === "unclassified" ? null : (
        <span class={`chip chip-reg reg-${data.register}`}>
          <span aria-hidden="true">{REGISTER_ICON[data.register]}</span> {t(`register.${data.register}`)}
        </span>
      );
    case "meaningVi":
      return data.meaningVi ? (
        <p class="f-meaning">
          <span class="flag" aria-hidden="true">VI</span>
          {data.meaningVi}
        </p>
      ) : null;
    case "definitionEn":
      return data.definitionEn ? (
        <p class="f-definition">
          <span class="flag" aria-hidden="true">EN</span>
          {data.definitionEn}
        </p>
      ) : null;
    case "contextMeaningVi":
      return data.contextMeaningVi && data.contextMeaningVi !== data.meaningVi ? (
        <p class="f-context-meaning">
          <span class="f-label">{t("field.contextMeaningVi")}</span>
          {data.contextMeaningVi}
        </p>
      ) : null;
    case "prepositions":
      return extras?.prepositions.length ? (
        <section class="f-section">
          <h4 class="f-label">{t("field.prepositions")}</h4>
          <ul class="f-list f-preps">
            {extras.prepositions.map((p, i) => (
              <li key={`${i}:${p.pattern}`}>
                <strong>{p.pattern}</strong> <span class="muted">{p.meaningVi}</span>
                {p.example ? <span class="f-example">{p.example}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null;
    case "wordFamily":
      return extras?.wordFamily.length ? (
        <section class="f-section">
          <h4 class="f-label">{t("field.wordFamily")}</h4>
          <ul class="f-list f-family">
            {extras.wordFamily.map((w, i) => (
              <li key={`${i}:${w.word}`}>
                <strong>{w.word}</strong>
                {w.partOfSpeech ? <span class="tag">{w.partOfSpeech}</span> : null}
                <span class="muted">{w.meaningVi}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null;
    case "singleVerbs":
      return extras?.singleVerbs.length ? (
        <section class="f-section">
          <h4 class="f-label">{t("field.singleVerbs")}</h4>
          <SynonymList items={extras.singleVerbs} t={t} />
        </section>
      ) : null;
    case "senses":
      return data.senses.length ? (
        <div class="f-senses">
          {data.senses.map((s) => (
            <section key={s.senseKey} class={s.senseKey === data.contextSenseKey ? "f-section sense sense-current" : "f-section sense"}>
              <h4 class="f-label">
                {t("field.senses")} · {s.label} <span class="muted">({s.meaningVi})</span>
              </h4>
              <SynonymList items={s.synonyms} t={t} />
            </section>
          ))}
        </div>
      ) : null;
    case "examples":
      return data.examples.length ? (
        <section class="f-section">
          <h4 class="f-label">{t("field.examples")}</h4>
          <ul class="f-list f-examples">
            {data.examples.map((ex, i) => (
              <li key={`${i}:${ex.text}`}>
                <RegMark register={ex.register} t={t} /> {ex.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null;
    default:
      return null;
  }
}
