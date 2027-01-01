const PDF_RULE_ID = 1;
/** Session "allow" rules for "open in Chrome's viewer" use ids above this, one per tab. */
const ALLOW_RULE_BASE = 1000;

/** Top-level navigations to a URL whose path ends in `.pdf` (http, https, file). */
export const PDF_URL_REGEX = "^(https?|file)://[^#]*\\.pdf([?#].*)?$";

const VIEWER_PATH = "/pdf-viewer.html";

export function viewerUrl(pdfUrl: string): string {
  return `${browser.runtime.getURL(VIEWER_PATH)}?file=${encodeURIComponent(pdfUrl)}`;
}

/**
 * The PDF URL after "?file=" in a viewer URL. The redirect rule appends it raw (it may itself
 * contain `?`/`&`), while links we build encode it — accept both. Only http(s) and file URLs.
 */
export function pdfUrlFromViewerUrl(href: string): URL | null {
  const at = href.indexOf("?file=");
  if (at < 0) return null;
  let raw = href.slice(at + "?file=".length);
  if (/^(https?|file)%3A/i.test(raw)) {
    try {
      raw = decodeURIComponent(raw);
    } catch {
      return null;
    }
  }
  try {
    const url = new URL(raw);
    return ["http:", "https:", "file:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

/**
 * Registers (or refreshes) the dynamic rule that opens PDFs in our bundled viewer instead of
 * Chrome's built-in one, so selection lookup works there too. Idempotent.
 * The viewer's own fetch of the PDF is not a main_frame request, so it is never redirected.
 */
export async function installPdfRedirect(): Promise<void> {
  await browser.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [PDF_RULE_ID],
    addRules: [
      {
        id: PDF_RULE_ID,
        priority: 1,
        condition: { regexFilter: PDF_URL_REGEX, resourceTypes: ["main_frame"] },
        action: {
          type: "redirect",
          // \0 = the whole matched URL; the viewer reads everything after "?file=" raw.
          redirect: { regexSubstitution: `${browser.runtime.getURL(VIEWER_PATH)}?file=\\0` },
        },
      },
    ],
  });
}

/**
 * "Open in Chrome's viewer": lets this one tab load this one PDF without the redirect, via a
 * higher-priority session allow rule. The URL comes from the requesting viewer page's own
 * address (sender.url), never from the message payload; the viewer navigates itself.
 */
export async function allowOriginalPdf(tabId: number, senderUrl: string): Promise<URL | null> {
  if (!senderUrl.startsWith(browser.runtime.getURL(VIEWER_PATH))) return null;
  const pdf = pdfUrlFromViewerUrl(senderUrl);
  if (!pdf) return null;
  const id = ALLOW_RULE_BASE + tabId;
  await browser.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [id],
    addRules: [
      {
        id,
        priority: 2,
        // `|...|` anchors both ends: exactly this URL, only in this tab.
        condition: { urlFilter: `|${pdf.href}|`, tabIds: [tabId], resourceTypes: ["main_frame"] },
        action: { type: "allow" },
      },
    ],
  });
  return pdf;
}

export async function forgetOriginalPdfAllow(tabId: number): Promise<void> {
  await browser.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ALLOW_RULE_BASE + tabId] }).catch(() => undefined);
}
