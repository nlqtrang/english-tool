import { useEffect, useState } from "preact/hooks";
import { RELEASES_PAGE_URL } from "@english-tool/core";
import { sharedStrings, useT } from "@english-tool/ui";
import { isErrorResponse, send } from "../messages";
import { popupStrings } from "./strings";

/** Shown in the popup and Options only while a newer release exists. */
export function UpdateBanner() {
  const t = useT(popupStrings);
  const ts = useT(sharedStrings);
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    void send({ type: "update-status" })
      .then((r) => {
        if (!isErrorResponse(r) && r.available) setVersion(r.latestVersion);
      })
      .catch(() => undefined);
  }, []);

  if (version === null) return null;
  return (
    <div class="card stack" role="status" style={{ padding: "12px" }}>
      <div class="row">
        <b>{t("update.available", { version })}</b>
        {/* Fixed URL, never one from the API response. */}
        <a class="btn" href={RELEASES_PAGE_URL} target="_blank" rel="noreferrer noopener">
          {ts("common.download")}
        </a>
      </div>
      <p class="muted small">{t("update.hint")}</p>
    </div>
  );
}
