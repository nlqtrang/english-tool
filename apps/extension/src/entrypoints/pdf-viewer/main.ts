import { GlobalWorkerOptions, TextLayer, getDocument, type PDFDocumentProxy } from "pdfjs-dist";
// Bundled with the extension — never loaded from a CDN.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { pdfUrlFromViewerUrl } from "../../background/pdf";
import { mountCapture } from "../../capture/mount";
import { isErrorResponse, send } from "../../messages";
import "./viewer.css";

GlobalWorkerOptions.workerSrc = workerUrl;

const PAGE_GAP = 16;
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.5;

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el;
};

function fileName(url: URL): string {
  const last = url.pathname.split("/").filter(Boolean).at(-1) ?? url.hostname;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * Leaves our viewer for Chrome's own (download, print, logged-in PDFs we cannot load). The
 * background lets this tab load this PDF once without the redirect; then we navigate to it.
 */
async function openInChrome(): Promise<void> {
  const res = await send({ type: "open-original-pdf" }).catch(() => null);
  if (res && !isErrorResponse(res)) location.href = res.url;
}

function escapeButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "escape";
  button.textContent = "Mở bằng trình xem của Chrome";
  button.title = "Để tải về, in, hoặc mở PDF cần đăng nhập";
  button.addEventListener("click", () => void openInChrome());
  return button;
}

function showError(message: string, withEscape: boolean): void {
  $("status").textContent = "Lỗi";
  const box = document.createElement("div");
  box.className = "error";
  const text = document.createElement("p");
  text.textContent = message;
  box.append(text);
  if (withEscape) box.append(escapeButton());
  $("pages").replaceChildren(box);
}

async function renderPage(doc: PDFDocumentProxy, pageNo: number, holder: HTMLElement, scale: number): Promise<void> {
  const page = await doc.getPage(pageNo);
  const viewport = page.getViewport({ scale });
  const dpr = window.devicePixelRatio || 1;

  holder.style.width = `${Math.floor(viewport.width)}px`;
  holder.style.height = `${Math.floor(viewport.height)}px`;
  holder.style.setProperty("--total-scale-factor", String(scale));

  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const textDiv = document.createElement("div");
  textDiv.className = "textLayer";
  holder.replaceChildren(canvas, textDiv);

  await page.render({ canvas, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] }).promise;
  await new TextLayer({ textContentSource: page.streamTextContent(), container: textDiv, viewport }).render();

  // Keep selections from jumping to the page end while dragging (same trick as pdf.js' viewer).
  const end = document.createElement("div");
  end.className = "endOfContent";
  textDiv.append(end);
  textDiv.addEventListener("mousedown", () => textDiv.classList.add("selecting"));
  document.addEventListener("mouseup", () => textDiv.classList.remove("selecting"));
}

async function open(url: URL): Promise<void> {
  const name = fileName(url);
  document.title = `${name} — English Tool`;
  $("name").textContent = name;
  // Saves record the PDF itself as the source, not this viewer page.
  void mountCapture(null, document, () => ({ url: url.href, title: name }));

  // The viewer runs on the extension origin, where the PDF.js data files are bundled.
  const base = `${location.origin}/pdfjs/`;
  const doc = await getDocument({
    url: url.href,
    // Send the site's cookies (host permission allows it) so PDFs behind a login still load.
    withCredentials: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    cMapUrl: `${base}cmaps/`,
    iccUrl: `${base}iccs/`,
    wasmUrl: `${base}wasm/`,
  }).promise;

  const first = await doc.getPage(1);
  const natural = first.getViewport({ scale: 1 });
  const available = Math.min(document.documentElement.clientWidth - 2 * PAGE_GAP, 1100);
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, available / natural.width));

  // Placeholders sized like page 1; each page renders when it comes near the viewport.
  const pages = $("pages");
  const holders = Array.from({ length: doc.numPages }, (_, i) => {
    const holder = document.createElement("div");
    holder.className = "page";
    holder.dataset.page = String(i + 1);
    holder.style.width = `${Math.floor(natural.width * scale)}px`;
    holder.style.height = `${Math.floor(natural.height * scale)}px`;
    return holder;
  });
  pages.replaceChildren(...holders);
  $("status").textContent = `${doc.numPages} trang`;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
        observer.unobserve(entry.target);
        const pageNo = Number(entry.target.dataset.page);
        renderPage(doc, pageNo, entry.target, scale).catch(() => {
          entry.target.textContent = `Không hiển thị được trang ${pageNo}.`;
        });
      }
    },
    { rootMargin: "800px 0px" },
  );
  holders.forEach((h) => observer.observe(h));
}

async function main(): Promise<void> {
  const url = pdfUrlFromViewerUrl(location.href);
  if (!url) {
    showError("Không có đường dẫn PDF hợp lệ (chỉ hỗ trợ http, https và file).", false);
    return;
  }
  $("bar").append(escapeButton());
  try {
    await open(url);
  } catch {
    showError(
      url.protocol === "file:"
        ? "Không mở được file PDF trên máy. Hãy bật “Cho phép truy cập URL của tệp” cho English Tool trong chrome://extensions."
        : "Không tải được file PDF này trong English Tool (mất mạng, link hỏng, hoặc trang cần đăng nhập).",
      true,
    );
  }
}

void main();
