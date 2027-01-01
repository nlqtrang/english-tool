import { useEffect, useState } from "preact/hooks";
import { WEB_APP_URL } from "@english-tool/core";
import { viewerUrl } from "../../background/pdf";
import type { Settings } from "@english-tool/core";
import { applyTheme, I18nProvider, localeOf, sharedStrings, useLang, useT } from "@english-tool/ui";
import { isErrorResponse, send } from "../../messages";
import { UpdateBanner } from "../../ui/UpdateBanner";
import { popupStrings } from "./strings";

const PDF_IN_URL = /\.pdf($|[?#])|\/pdf\//i;

/**
 * Whether the active tab shows a PDF: by URL first, then (for http/https only) by asking the
 * server for the content type — covers links like arxiv.org/pdf/1706.03762 with no ".pdf".
 */
async function looksLikePdf(url: URL): Promise<boolean> {
  if (!["http:", "https:", "file:"].includes(url.protocol)) return false;
  if (PDF_IN_URL.test(url.pathname + url.search)) return true;
  if (url.protocol === "file:") return false;
  try {
    const res = await fetch(url.href, { method: "HEAD", signal: AbortSignal.timeout(3000), credentials: "omit" });
    return (res.headers.get("content-type") ?? "").toLowerCase().includes("application/pdf");
  } catch {
    return false;
  }
}

function Popup() {
  const t = useT(popupStrings);
  const ts = useT(sharedStrings);
  const number = new Intl.NumberFormat(localeOf(useLang()));
  const [stats, setStats] = useState<{ total: number; pending: number; hasKey: boolean } | null>(null);
  const [pdfTab, setPdfTab] = useState<{ id: number; url: string } | null>(null);

  useEffect(() => {
    void send({ type: "stats" }).then((r) => !isErrorResponse(r) && setStats(r));
    void browser.tabs.query({ active: true, currentWindow: true }).then(async ([tab]) => {
      if (tab?.id === undefined || !tab.url) return;
      const url = new URL(tab.url);
      if (await looksLikePdf(url)) setPdfTab({ id: tab.id, url: tab.url });
    });
  }, []);

  const openPdf = async () => {
    if (!pdfTab) return;
    await browser.tabs.update(pdfTab.id, { url: viewerUrl(pdfTab.url) });
    window.close();
  };

  return (
    <main class="stack" style={{ width: "300px", padding: "16px" }}>
      <h1 style={{ fontSize: "16px" }}>English Tool</h1>
      <UpdateBanner />
      <p aria-live="polite">
        {stats ? (
          <>
            <b style={{ fontSize: "22px" }}>{number.format(stats.total)}</b> {t("cards")}
            {stats.pending > 0 ? (
              <span class="muted small">
                {" "}
                · {number.format(stats.pending)} {stats.hasKey ? t("pending.withKey") : t("pending.noKey")}
              </span>
            ) : null}
          </>
        ) : (
          <span class="muted">{ts("state.loading")}</span>
        )}
      </p>
      {pdfTab ? (
        <button type="button" class="btn btn-primary" style={{ width: "100%" }} onClick={() => void openPdf()}>
          {t("openPdf")}
        </button>
      ) : null}
      <div class="row">
        <button
          type="button"
          class="btn"
          style={{ flex: 1 }}
          onClick={() => {
            // Fixed URL from core config; reviews sync back once signed in on both sides.
            void browser.tabs.create({ url: WEB_APP_URL });
            window.close();
          }}
        >
          {t("review")}
        </button>
        <button
          type="button"
          class="btn"
          style={{ flex: 1 }}
          onClick={() => {
            void browser.runtime.openOptionsPage();
            window.close();
          }}
        >
          {t("settings")}
        </button>
      </div>
      <p class="muted small">
        {t("hint")}<kbd>Alt+Shift+S</kbd>
      </p>
    </main>
  );
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    void send({ type: "get-settings" }).then((r) => !isErrorResponse(r) && setSettings(r));
  }, []);
  const theme = settings?.theme ?? "system";
  const lang = settings?.language ?? "vi";
  useEffect(() => applyTheme(document.documentElement, theme), [theme]);
  useEffect(() => {
    document.documentElement.lang = localeOf(lang);
  }, [lang]);
  return (
    <I18nProvider lang={lang}>
      <Popup />
    </I18nProvider>
  );
}
