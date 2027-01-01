// Visual-check tool: loads the built extension into Playwright's bundled Chromium,
// opens a URL, optionally selects text, and saves a screenshot.
// Usage: pnpm look <url> <out.png> [--select "<text>"] [--mobile] [--width <px>] [--dark] [--wait <ms>]
//   --mobile: 390x844 viewport; --width: viewport width in px (overrides --mobile's width);
//   --dark: emulate prefers-color-scheme: dark (the "system" theme follows it).
import { chromium } from "playwright";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const args = process.argv.slice(2);
const [url, out] = args;
if (!url || !out) {
  console.error('usage: pnpm look <url> <out.png> [--select "<text>"] [--mobile] [--width <px>] [--dark] [--wait <ms>]');
  process.exit(2);
}
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const selectText = flag("--select");
const waitMs = Number(flag("--wait") ?? "2000");
const mobile = args.includes("--mobile");
const dark = args.includes("--dark");
const width = Number(flag("--width") ?? (mobile ? "390" : "1280"));
const height = mobile || width < 600 ? 844 : 900;

const ext = resolve("apps/extension/.output/chrome-mv3");
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "et-look-")), {
  channel: "chromium",
  headless: true,
  viewport: { width, height },
  colorScheme: dark ? "dark" : "light",
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});

let [worker] = context.serviceWorkers();
worker ??= await context.waitForEvent("serviceworker", { timeout: 10_000 }).catch(() => undefined);
const extensionId = worker ? new URL(worker.url()).host : "(no service worker)";
console.log(`extension id: ${extensionId}`);

const page = await context.newPage();
const target = url.replace("{ext}", extensionId);
await page.goto(target, { waitUntil: "load" });
await page.waitForLoadState("networkidle").catch(() => undefined);

if (selectText) {
  const found = await page.evaluate((needle) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.textContent?.indexOf(needle) ?? -1;
      if (i < 0) continue;
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + needle.length);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      const r = range.getBoundingClientRect();
      window.scrollTo(0, window.scrollY + r.top - 200);
      const r2 = range.getBoundingClientRect();
      document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, clientX: r2.right, clientY: r2.bottom }));
      return true;
    }
    return false;
  }, selectText);
  console.log(found ? `selected "${selectText}"` : `text not found: "${selectText}"`);
}

await page.waitForTimeout(waitMs);
mkdirSync(dirname(resolve(out)), { recursive: true });
await page.screenshot({ path: out });
console.log(`saved ${out}`);
await context.close();
