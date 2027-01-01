export function Choice<T extends string>(props: {
  name: string;
  value: T;
  current: T;
  onPick: (v: T) => void;
  title: string;
  hint?: string;
}) {
  return (
    <label class="choice">
      <input type="radio" name={props.name} checked={props.current === props.value} onChange={() => props.onPick(props.value)} />
      <span>
        <b>{props.title}</b>
        {props.hint ? <span class="muted small" style={{ display: "block" }}>{props.hint}</span> : null}
      </span>
    </label>
  );
}
