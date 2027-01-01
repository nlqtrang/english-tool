import { useEffect, useState } from "preact/hooks";
import { sharedStrings, useT } from "@english-tool/ui";
import type { GeminiStatus } from "../../messages";
import { call } from "./call";
import { optionsStrings } from "./strings";

const API_KEY_URL = "https://aistudio.google.com/app/apikey";

const GEMINI_STATUS: Record<
  GeminiStatus,
  { key: "gemini.status.ok" | "gemini.status.noKey" | "gemini.status.invalidKey" | "gemini.status.quota" | "gemini.status.offline" | "gemini.status.badResponse"; tone: "ok" | "warn" | "danger" }
> = {
  ok: { key: "gemini.status.ok", tone: "ok" },
  "no-key": { key: "gemini.status.noKey", tone: "warn" },
  "invalid-key": { key: "gemini.status.invalidKey", tone: "danger" },
  quota: { key: "gemini.status.quota", tone: "warn" },
  offline: { key: "gemini.status.offline", tone: "warn" },
  "bad-response": { key: "gemini.status.badResponse", tone: "warn" },
};

export function GeminiSection() {
  const t = useT(optionsStrings);
  const ts = useT(sharedStrings);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<GeminiStatus | "checking" | null>(null);

  useEffect(() => {
    void call({ type: "get-gemini-status" }).then((r) => {
      setHasKey(r.hasKey);
      if (r.hasKey) {
        setStatus("checking");
        void call({ type: "test-gemini" }).then((s) => setStatus(s.status));
      } else setStatus("no-key");
    });
  }, []);

  const saveKey = async (key: string) => {
    setStatus("checking");
    const r = await call({ type: "set-gemini-key", key }).catch(() => ({ status: "bad-response" as const }));
    setStatus(r.status);
    setHasKey(key.trim() !== "");
    setDraft("");
  };

  const shown = status && status !== "checking" ? GEMINI_STATUS[status] : null;

  return (
    <section class="card stack" aria-labelledby="sec-gemini">
      <h2 id="sec-gemini">{t("gemini.title")}</h2>
      <p class="muted">{t("gemini.intro")}</p>
      <ol class="small">
        <li>
          {t("gemini.step1Pre")}
          <a href={API_KEY_URL} target="_blank" rel="noreferrer noopener">
            Google AI Studio
          </a>
          {t("gemini.step1Post")}
        </li>
        <li>
          {t("gemini.step2Pre")}
          <b>Create API key</b>
          {t("gemini.step2Post")}
        </li>
        <li>
          {t("gemini.step3Pre")}
          <b>{ts("action.save")}</b>.
        </li>
      </ol>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) void saveKey(draft);
        }}
      >
        <label class="sr-only" for="gemini-key">
          {t("gemini.keyLabel")}
        </label>
        <input
          id="gemini-key"
          class="input"
          style={{ flex: "1 1 260px" }}
          type="password"
          autocomplete="off"
          spellcheck={false}
          placeholder={hasKey ? t("gemini.placeholderSaved") : t("gemini.placeholderNew")}
          value={draft}
          onInput={(e) => setDraft(e.currentTarget.value)}
        />
        <button class="btn btn-primary" type="submit" disabled={!draft.trim() || status === "checking"}>
          {ts("action.save")}
        </button>
        {/* Only for first-time setup; the 3-step guide above keeps the link once a key exists. */}
        {hasKey === false ? (
          <a class="btn" href={API_KEY_URL} target="_blank" rel="noreferrer noopener">
            {t("gemini.getKey")}
          </a>
        ) : null}
      </form>
      <div class="row small" role="status" aria-live="polite">
        {status === "checking" ? <span class="muted">{t("gemini.checking")}</span> : null}
        {shown ? <span class={shown.tone}>{t(shown.key)}</span> : null}
        {hasKey && status !== "checking" ? (
          <>
            <button type="button" class="btn-link" onClick={() => void call({ type: "test-gemini" }).then((s) => setStatus(s.status))}>
              {t("gemini.recheck")}
            </button>
            <button type="button" class="btn-link danger" onClick={() => void saveKey("")}>
              {t("gemini.remove")}
            </button>
          </>
        ) : null}
      </div>
    </section>
  );
}
