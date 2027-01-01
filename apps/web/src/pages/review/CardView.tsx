import type { ComponentChildren } from "preact";
import { MODES, type Card, type DisplayMode, type Direction, type FieldId } from "@english-tool/core";
import { useT } from "@english-tool/ui";
import { Field } from "../../ui/Field";
import { reviewStrings } from "./strings";

/**
 * The context meaning is hidden by Field when it is empty or equal to the general meaning,
 * which would leave a Vietnamese front (or compact back) blank: show the general meaning instead.
 */
function effective(fields: FieldId[], card: Card): FieldId[] {
  const d = card.data;
  const needsFallback = d !== null && (d.contextMeaningVi === "" || d.contextMeaningVi === d.meaningVi);
  return fields.map((f) => (f === "contextMeaningVi" && needsFallback ? "meaningVi" : f));
}

/**
 * The review card. `tools` is drawn in the card's top bar. Each new card slides in and each
 * reveal plays a flip; both come from the `key` the caller gives (no motion when reduced).
 */
export function CardView({
  card,
  direction,
  mode,
  revealed,
  tools,
}: {
  card: Card;
  direction: Direction;
  mode: DisplayMode;
  revealed: boolean;
  tools: ComponentChildren;
}) {
  const t = useT(reviewStrings);
  const cfg = MODES[mode];
  const front = [...new Set(effective(cfg.front[direction], card))];
  const back = [...new Set(effective(cfg.back[direction], card))].filter((f) => !front.includes(f));
  return (
    <article class={`rv-card surface surface-raised ${revealed ? "rv-card-back" : "rv-card-front"}`}>
      <header class="rv-card-bar">
        <span class="chip rv-dir">{t(`dir.${direction}`)}</span>
        <div class="rv-card-tools">{tools}</div>
      </header>
      {/* The recognition front is English: lets long headwords hyphenate instead of splitting anywhere. */}
      <div class={`rv-front rv-front-${direction}`} lang={direction === "recognition" ? "en" : undefined}>
        {front.map((id) => (
          <Field key={id} id={id} card={card} />
        ))}
      </div>
      {revealed ? (
        <div class="rv-back">
          {back.map((id) => (
            <Field key={id} id={id} card={card} />
          ))}
        </div>
      ) : null}
    </article>
  );
}
