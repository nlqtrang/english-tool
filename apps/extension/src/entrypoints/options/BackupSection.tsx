import { useRef, useState } from "preact/hooks";
import { sharedStrings, useT } from "@english-tool/ui";
import { isErrorResponse, MAX_IMPORT_CHARS, send } from "../../messages";
import { call } from "./call";
import { optionsStrings } from "./strings";

export function BackupSection() {
  const t = useT(optionsStrings);
  const ts = useT(sharedStrings);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "danger" } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    const { json, fileName } = await call({ type: "export" });
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ text: t("backup.exported", { file: fileName }), tone: "ok" });
  };

  const doImport = async (f: File) => {
    if (f.size > MAX_IMPORT_CHARS) {
      setMessage({ text: t("backup.tooLarge"), tone: "danger" });
      return;
    }
    const res = await send({ type: "import", json: await f.text() });
    setMessage(
      isErrorResponse(res)
        ? { text: res.error === "file-too-new" ? ts("backup.tooNewExtension") : t("backup.invalid"), tone: "danger" }
        : { text: t("backup.imported", { cards: res.cards, sets: res.sets }), tone: "ok" },
    );
  };

  return (
    <section class="card stack" aria-labelledby="sec-backup">
      <h2 id="sec-backup">{t("backup.title")}</h2>
      <p class="muted">{t("backup.intro")}</p>
      <div class="row">
        <button type="button" class="btn" onClick={() => void doExport()}>
          {t("backup.export")}
        </button>
        <button type="button" class="btn" onClick={() => file.current?.click()}>
          {t("backup.import")}
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (f) void doImport(f);
          }}
        />
      </div>
      {message ? (
        <p class={`small ${message.tone}`} role="status">
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
