import { useEffect, useState } from "preact/hooks";
import { IconAlert, IconCheck } from "@english-tool/ui";

/** `ok` shows a check, `error` an alert icon and stays longer; `info` is plain text. */
export type ToastTone = "info" | "ok" | "error";

interface ToastMessage {
  text: string;
  tone: ToastTone;
}

type Listener = (msg: ToastMessage) => void;
const listeners = new Set<Listener>();

/** Shows a short message above the navigation. `text` must already be translated. */
export function showToast(text: string, tone: ToastTone = "info"): void {
  for (const fn of listeners) fn({ text, tone });
}

export function ToastHost() {
  const [msg, setMsg] = useState<ToastMessage | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const fn: Listener = (m) => {
      setMsg(m);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMsg(null), m.tone === "error" ? 5000 : 3000);
    };
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div class="toast-host" role="status" aria-live="polite">
      {msg ? (
        <div class={`toast toast-${msg.tone}`}>
          {msg.tone === "ok" ? <IconCheck class="toast-icon" /> : null}
          {msg.tone === "error" ? <IconAlert class="toast-icon" /> : null}
          <span>{msg.text}</span>
        </div>
      ) : null}
    </div>
  );
}
