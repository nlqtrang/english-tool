import type { FieldId, LookupResult, Register } from "@english-tool/core";

export const REGISTER_LABEL: Record<Register, { icon: string; label: string }> = {
  common: { icon: "🗣", label: "Thông dụng" },
  formal: { icon: "📝", label: "Trang trọng" },
  academic: { icon: "🎓", label: "Học thuật" },
  unclassified: { icon: "·", label: "Chưa phân loại" },
};

export function RegisterBadge({ register }: { register: Register }) {
  const r = REGISTER_LABEL[register];
  return (
    <span class={`et-badge et-reg-${register}`} title={r.label}>
      {r.icon} {r.label}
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

/** Renders one field of a lookup result. Strings are rendered as text only (never HTML). */
export function Field({ id, result, context }: { id: FieldId; result: LookupResult; context: string }) {
  switch (id) {
    case "headword":
      return <div class="et-headword">{result.headword}</div>;
    case "partOfSpeech":
      return result.partOfSpeech ? <span class="et-pos">{result.partOfSpeech}</span> : null;
    case "ipa":
      return (
        <span class="et-ipa">
          {result.ipa ? <span>{result.ipa}</span> : null}
          {result.kind !== "sentence" ? (
            <button type="button" class="et-icon-btn" aria-label="Nghe phát âm" onClick={() => speak(result)}>
              🔊
            </button>
          ) : null}
        </span>
      );
    case "register":
      // "unclassified" only means Gemini has not filled it yet — not worth a badge.
      return result.register === "unclassified" ? null : <RegisterBadge register={result.register} />;
    case "meaningVi":
      return result.meaningVi ? (
        <p class="et-meaning">
          <span class="et-flag" aria-hidden="true">VI</span>
          {result.meaningVi}
        </p>
      ) : null;
    case "definitionEn":
      return result.definitionEn ? (
        <p class="et-definition">
          <span class="et-flag" aria-hidden="true">EN</span>
          {result.definitionEn}
        </p>
      ) : null;
    case "contextMeaningVi":
      return result.contextMeaningVi && result.contextMeaningVi !== result.meaningVi ? (
        <p class="et-context-meaning">
          <span class="et-label">Nghĩa trong câu</span>
          {result.contextMeaningVi}
        </p>
      ) : null;
    case "contextSentence":
      return context ? <blockquote class="et-context">{context}</blockquote> : null;
    case "senses":
      return result.senses.length ? (
        <div class="et-senses">
          {result.senses.map((s) => (
            <section
              key={s.senseKey}
              class={s.senseKey === result.contextSenseKey ? "et-sense et-sense-current" : "et-sense"}
            >
              <h4 class="et-sense-title">
                Đồng nghĩa · {s.label} <span class="et-sense-vi">({s.meaningVi})</span>
              </h4>
              <ul class="et-syn-list">
                {s.synonyms.map((syn) => (
                  <li key={syn.text} class="et-syn" title={syn.definitionEn}>
                    <span class="et-syn-icon" title={REGISTER_LABEL[syn.register].label}>
                      {REGISTER_LABEL[syn.register].icon}
                    </span>
                    <span class="et-syn-text">{syn.text}</span>
                    <span class="et-syn-vi">{syn.meaningVi}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null;
    case "examples":
      return result.examples.length ? (
        <ul class="et-examples">
          {result.examples.map((ex) => (
            <li key={ex.text}>
              <span class="et-syn-icon">{REGISTER_LABEL[ex.register].icon}</span> {ex.text}
            </li>
          ))}
        </ul>
      ) : null;
  }
}
