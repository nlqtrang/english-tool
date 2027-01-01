const PDF_RULE_ID = 1;

/** Top-level navigations to a URL whose path ends in `.pdf` (http, https, file). */
export const PDF_URL_REGEX = "^(https?|file)://[^#]*\\.pdf([?#].*)?$";

export function viewerUrl(pdfUrl: string): string {
  return `${browser.runtime.getURL("/pdf-viewer.html")}?file=${encodeURIComponent(pdfUrl)}`;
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
          redirect: { regexSubstitution: `${browser.runtime.getURL("/pdf-viewer.html")}?file=\\0` },
        },
      },
    ],
  });
}
