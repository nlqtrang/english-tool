import { useEffect, useState } from "preact/hooks";

type Listener = (text: string) => void;
const listeners = new Set<Listener>();

export function showToast(text: string): void {
  for (const fn of listeners) fn(text);
}

export function ToastHost() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const fn: Listener = (t) => {
      setText(t);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setText(null), 3000);
    };
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div class="toast-host" role="status" aria-live="polite">
      {text ? <div class="toast">{text}</div> : null}
    </div>
  );
}
