import "../../zod-config";
import { mountCapture } from "../../capture/mount";

export default defineContentScript({
  matches: ["<all_urls>"],
  // mountCapture injects its inlined CSS into the shadow root itself; nothing goes into the host page.
  cssInjectionMode: "manual",
  async main(ctx) {
    await mountCapture(ctx, document);
  },
});
