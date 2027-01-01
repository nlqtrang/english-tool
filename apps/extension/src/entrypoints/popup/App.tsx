import { useEffect, useState } from "preact/hooks";
import { WEB_APP_URL } from "@english-tool/core";
import { viewerUrl } from "../../background/pdf";
import { isErrorResponse, send } from "../../messages";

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

export function App() {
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
      <p aria-live="polite">
        {stats ? (
          <>
            <b style={{ fontSize: "22px" }}>{stats.total}</b> thẻ
            {stats.pending > 0 ? (
              <span class="muted small">
                {" "}
                · {stats.pending} {stats.hasKey ? "đang chờ bổ sung nghĩa" : "chờ Gemini key để bổ sung nghĩa"}
              </span>
            ) : null}
          </>
        ) : (
          <span class="muted">Đang tải…</span>
        )}
      </p>
      {pdfTab ? (
        <button type="button" class="btn btn-primary" style={{ width: "100%" }} onClick={() => void openPdf()}>
          Mở PDF này trong English Tool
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
          Ôn tập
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
          Cài đặt
        </button>
      </div>
      <p class="muted small">
        Bôi đen chữ trên trang để tra. Lưu nhanh: <kbd>Alt+Shift+S</kbd>
      </p>
    </main>
  );
}
