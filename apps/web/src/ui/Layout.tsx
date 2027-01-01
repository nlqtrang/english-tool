import type { ComponentChildren } from "preact";
import { href, type Route } from "../router";
import { relativeTime, useNow, useSyncStatus, type SyncStatus as SyncStatusValue } from "../sync/runner";
import { ToastHost } from "./Toast";

const NAV: { label: string; icon: string; route: Route; pages: Route["page"][] }[] = [
  { label: "Ôn tập", icon: "🧠", route: { page: "review", filter: { kind: "all" } }, pages: ["review"] },
  { label: "Thẻ", icon: "🗂", route: { page: "cards" }, pages: ["cards", "card"] },
  { label: "Thêm", icon: "➕", route: { page: "add" }, pages: ["add"] },
  { label: "Bộ thẻ", icon: "📚", route: { page: "sets" }, pages: ["sets"] },
  { label: "Cài đặt", icon: "⚙", route: { page: "settings" }, pages: ["settings"] },
];

function syncLabel(s: SyncStatusValue, now: number): string {
  switch (s.state) {
    case "signed-out":
      return "Chưa đăng nhập";
    case "syncing":
      return "Đang đồng bộ…";
    case "ok":
      return `Đã đồng bộ · ${relativeTime(s.at, now)}`;
    case "error":
      return s.error === "reauth" ? "Cần đăng nhập lại" : "Lỗi đồng bộ";
  }
}

/** Top-bar sync status; links to the account section in Settings. */
function SyncStatus() {
  const status = useSyncStatus();
  const now = useNow(30_000, Date.now);
  const tone = status.state === "error" ? " sync-status-bad" : "";
  return (
    <a class={`sync-status${tone}`} href={href({ page: "settings" })}>
      {syncLabel(status, now)}
    </a>
  );
}

export function Layout({ route, children }: { route: Route; children: ComponentChildren }) {
  return (
    <div class="shell">
      <header class="topbar">
        <span class="brand">English Tool</span>
        <SyncStatus />
      </header>
      <nav class="nav" aria-label="Điều hướng">
        {NAV.map((item) => (
          <a
            key={item.label}
            href={href(item.route)}
            class="nav-link"
            aria-current={item.pages.includes(route.page) ? "page" : undefined}
          >
            <span class="nav-icon" aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
          </a>
        ))}
      </nav>
      <main class="content">{children}</main>
      <ToastHost />
    </div>
  );
}
