import type { FieldId, LookupResult, Register, Synonym } from "@english-tool/core";
import { IconSpeak, sharedStrings, useT, type Params, type SharedKey } from "@english-tool/ui";

type T = (key: SharedKey, params?: Params) => string;

const REGISTER_ICON: Record<Register, string> = {
  common: "🗣",
  formal: "📝",
  academic: "🎓",
  unclassified: "·",
};

function RegisterBadge({ register, t }: { register: Register; t: T }) {
  const label = t(`register.${register}`);
  return (
    <span class={`et-badge et-reg-${register}`} title={label}>
      <span aria-hidden="true">{REGISTER_ICON[register]}</span> {label}
    </span>
  );
}

/** Icon-only register marker for list items, with the name for assistive tech. */
function RegMark({ register, t }: { register: Register; t: T }) {
  const label = t(`register.${register}`);
  return (
    <span class="et-syn-icon" title={label}>
      <span aria-hidden="true">{REGISTER_ICON[register]}</span>
      <span class="et-sr-only">{label}</span>
    </span>
  );
}

function speak(result: LookupResult) {
  // Only play https audio; anything else (or a CSP block) falls back to speech synthesis.
  if (result.audioUrl && /^https:\/\//.test(result.audioUrl)) {
    new Audio(result.audioUrl).play().catch(() => speakTts(result.headword));
  } else {
    speakTts(result.headword);
  }
}

function speakTts(text: string) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function SynonymList({ items, t }: { items: Synonym[]; t: T }) {
  return (
    <ul class="et-list">
      {items.map((syn) => (
        <li key={syn.text} class="et-syn" title={syn.definitionEn}>
          <RegMark register={syn.register} t={t} />
          <span class="et-grow">
            <strong lang="en">{syn.text}</strong> <span class="et-muted">{syn.meaningVi}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Renders one field of a lookup result. Strings are rendered as text only (never HTML). */
export function Field({ id, result, context }: { id: FieldId; result: LookupResult; context: string }) {
  const t = useT(sharedStrings);
  const extras = result.extras;
  switch (id) {
    case "headword":
      return (
        <div class="et-headword" lang="en">
          {result.headword}
        </div>
      );
    case "partOfSpeech":
      return result.partOfSpeech ? <span class="et-pos">{result.partOfSpeech}</span> : null;
    case "ipa":
      return (
        <span class="et-ipa">
          {result.ipa ? <span>{result.ipa}</span> : null}
          {result.kind !== "sentence" ? (
            <button type="button" class="et-icon-btn" aria-label={t("speak")} title={t("speak")} onClick={() => speak(result)}>
              <IconSpeak size={20} />
            </button>
          ) : null}
        </span>
      );
    case "register":
      // "unclassified" only means Gemini has not filled it yet — not worth a badge.
      return result.register === "unclassified" ? null : <RegisterBadge register={result.register} t={t} />;
    case "meaningVi":
      return result.meaningVi ? (
        <p class="et-meaning">
          <span class="et-flag" aria-hidden="true">VI</span>
          {result.meaningVi}
        </p>
      ) : null;
    case "definitionEn":
      return result.definitionEn ? (
        <p class="et-definition" lang="en">
          <span class="et-flag" aria-hidden="true">EN</span>
          {result.definitionEn}
        </p>
      ) : null;
    case "contextMeaningVi":
      return result.contextMeaningVi && result.contextMeaningVi !== result.meaningVi ? (
        <p class="et-context-meaning">
          <span class="et-label">{t("field.contextMeaningVi")}</span>
          {result.contextMeaningVi}
        </p>
      ) : null;
    case "contextSentence":
      return context ? (
        <blockquote class="et-context" lang="en">
          {context}
        </blockquote>
      ) : null;
    case "prepositions":
      return extras?.prepositions.length ? (
        <section class="et-section">
          <h4 class="et-label">{t("field.prepositions")}</h4>
          <ul class="et-list">
            {extras.prepositions.map((p) => (
              <li key={p.pattern} class="et-item">
                <span>
                  <strong lang="en">{p.pattern}</strong> <span class="et-muted">{p.meaningVi}</span>
                </span>
                {p.example ? (
                  <span class="et-example" lang="en">
                    {p.example}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null;
    case "wordFamily":
      return extras?.wordFamily.length ? (
        <section class="et-section">
          <h4 class="et-label">{t("field.wordFamily")}</h4>
          <ul class="et-list">
            {extras.wordFamily.map((w) => (
              <li key={`${w.word}|${w.partOfSpeech}`} class="et-item et-family">
                <strong lang="en">{w.word}</strong>
                {w.partOfSpeech ? <span class="et-tag">{w.partOfSpeech}</span> : null}
                <span class="et-muted">{w.meaningVi}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null;
    case "singleVerbs":
      return extras?.singleVerbs.length ? (
        <section class="et-section">
          <h4 class="et-label">{t("field.singleVerbs")}</h4>
          <SynonymList items={extras.singleVerbs} t={t} />
        </section>
      ) : null;
    case "senses":
      return result.senses.length ? (
        <div class="et-senses">
          {result.senses.map((s) => (
            <section key={s.senseKey} class={s.senseKey === result.contextSenseKey ? "et-sense et-sense-current" : "et-sense"}>
              <h4 class="et-sense-title">
                {t("field.senses")} · <span lang="en">{s.label}</span> <span class="et-muted">({s.meaningVi})</span>
              </h4>
              <SynonymList items={s.synonyms} t={t} />
            </section>
          ))}
        </div>
      ) : null;
    case "examples":
      return result.examples.length ? (
        <section class="et-section">
          <h4 class="et-label">{t("field.examples")}</h4>
          <ul class="et-list">
            {result.examples.map((ex) => (
              <li key={ex.text} class="et-syn">
                <RegMark register={ex.register} t={t} />
                <span class="et-grow" lang="en">
                  {ex.text}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null;
    default:
      return null;
  }
}
