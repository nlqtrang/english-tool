import type { ComponentChildren } from "preact";
import { IconCheck, type IconComponent } from "@english-tool/ui";

/** Section title row: a tinted icon, the h2 (labels the section via `id`), an intro line. */
export function SectionHead({
  id,
  Icon,
  title,
  intro,
  children,
}: {
  id: string;
  Icon: IconComponent;
  title: string;
  intro?: string;
  /** Shown next to the title, e.g. a status chip. */
  children?: ComponentChildren;
}) {
  return (
    <header class="set-head">
      <span class="set-icon" aria-hidden="true">
        <Icon size={20} />
      </span>
      <div class="set-head-text">
        <div class="set-title-row">
          <h2 id={id}>{title}</h2>
          {children}
        </div>
        {intro ? <p class="set-intro">{intro}</p> : null}
      </div>
    </header>
  );
}

/** A desktop-only key cap inside a button; the button's text already names the action. */
export function KeyHint({ label }: { label: string }) {
  return (
    <kbd class="kbd-hint" aria-hidden="true">
      {label}
    </kbd>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  title: string;
  hint: string;
}

/**
 * One-of-many options shown as large pressable cards (title + hint). Buttons with
 * `aria-pressed` in a labelled group, like the base `.seg` control.
 */
export function Choices<T extends string>({
  labelledBy,
  options,
  current,
  onPick,
}: {
  labelledBy: string;
  options: ChoiceOption<T>[];
  current: T;
  onPick: (value: T) => void;
}) {
  return (
    <div class="set-choices" role="group" aria-labelledby={labelledBy}>
      {options.map((o) => {
        const on = o.value === current;
        return (
          <button key={o.value} type="button" class="set-choice" aria-pressed={on} onClick={() => onPick(o.value)}>
            <span class="set-choice-mark" aria-hidden="true">
              {on ? <IconCheck size={16} /> : null}
            </span>
            <span class="set-choice-text">
              <span class="set-choice-title">{o.title}</span>
              <span class="set-choice-hint">{o.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
