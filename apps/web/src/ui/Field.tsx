import type { JSX } from "preact";
import type { Card, FieldId, LookupResult, Register } from "@english-tool/core";

const REGISTER_LABEL: Record<Register, { icon: string; label: string }> = {
  common: { icon: "🗣", label: "Thông dụng" },
  formal: { icon: "📝", label: "Trang trọng" },
  academic: { icon: "🎓", label: "Học thuật" },
  unclassified: { icon: "·", label: "Chưa phân loại" },
};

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

/** Renders one field of a card. Strings are rendered as text only (never HTML). */
export function Field({ id, card }: { id: FieldId; card: Card }): JSX.Element | null {
  const data = card.data;
  const ctx = card.contexts.at(-1);
  if (id === "headword") return <div class="f-headword">{data?.headword ?? card.headword}</div>;
  if (id === "contextSentence") {
    if (!ctx?.sentence) return null;
    return (
      <blockquote class="f-context">
        {ctx.sentence}
        {ctx.sourceTitle ? (
          <cite>
            {isHttpUrl(ctx.sourceUrl) ? (
              <a href={ctx.sourceUrl} target="_blank" rel="noopener noreferrer">
                {ctx.sourceTitle}
              </a>
            ) : (
              ctx.sourceTitle
            )}
          </cite>
        ) : null}
      </blockquote>
    );
  }
  if (!data) return null;
  switch (id) {
    case "partOfSpeech":
      return data.partOfSpeech ? <span class="f-pos">{data.partOfSpeech}</span> : null;
    case "ipa":
      return (
        <span class="f-ipa">
          {data.ipa ? <span>{data.ipa}</span> : null}
          {data.kind !== "sentence" ? (
            <button type="button" class="icon-btn" aria-label="Nghe phát âm" onClick={() => speak(data)}>
              🔊
            </button>
          ) : null}
        </span>
      );
    case "register":
      return data.register === "unclassified" ? null : (
        <span class="badge">
          {REGISTER_LABEL[data.register].icon} {REGISTER_LABEL[data.register].label}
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
          <span class="label">Nghĩa trong câu</span>
          {data.contextMeaningVi}
        </p>
      ) : null;
    case "senses":
      return data.senses.length ? (
        <div class="f-senses">
          {data.senses.map((s) => (
            <section key={s.senseKey} class={s.senseKey === data.contextSenseKey ? "sense sense-current" : "sense"}>
              <h4>
                Đồng nghĩa · {s.label} <span class="muted">({s.meaningVi})</span>
              </h4>
              <ul class="syn-list">
                {s.synonyms.map((syn) => (
                  <li key={syn.text} title={syn.definitionEn}>
                    <span title={REGISTER_LABEL[syn.register].label}>{REGISTER_LABEL[syn.register].icon}</span>{" "}
                    <strong>{syn.text}</strong> <span class="muted">{syn.meaningVi}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null;
    case "examples":
      return data.examples.length ? (
        <ul class="f-examples">
          {data.examples.map((ex) => (
            <li key={ex.text}>
              {REGISTER_LABEL[ex.register].icon} {ex.text}
            </li>
          ))}
        </ul>
      ) : null;
    default:
      return null;
  }
}
