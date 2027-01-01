import { MODES, type Card, type DisplayMode, type Direction, type FieldId } from "@english-tool/core";
import { Field } from "../../ui/Field";

/**
 * The context meaning is hidden by Field when it is empty or equal to the general meaning,
 * which would leave a Vietnamese front (or compact back) blank: show the general meaning instead.
 */
function effective(fields: FieldId[], card: Card): FieldId[] {
  const d = card.data;
  const needsFallback = d !== null && (d.contextMeaningVi === "" || d.contextMeaningVi === d.meaningVi);
  return fields.map((f) => (f === "contextMeaningVi" && needsFallback ? "meaningVi" : f));
}

export function CardView({
  card,
  direction,
  mode,
  revealed,
}: {
  card: Card;
  direction: Direction;
  mode: DisplayMode;
  revealed: boolean;
}) {
  const cfg = MODES[mode];
  const front = [...new Set(effective(cfg.front[direction], card))];
  const back = [...new Set(effective(cfg.back[direction], card))].filter((f) => !front.includes(f));
  return (
    <div class="rv-card">
      <div class="rv-front">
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
    </div>
  );
}
