import { useState } from "preact/hooks";
import type { SyncErrorKind } from "@english-tool/core";
import { startSignIn } from "../../auth/signin";
import { getSyncRunner, relativeTime, useNow, useSyncStatus } from "../../sync/runner";
import { showToast } from "../../ui/Toast";

const ERROR_TEXT: Record<SyncErrorKind, string> = {
  "signed-out": "Chưa đăng nhập",
  reauth: "Cần đăng nhập lại",
  offline: "Lỗi đồng bộ: không có kết nối mạng. Sẽ thử lại khi có mạng.",
  "drive-error": "Lỗi đồng bộ: Google Drive đang gặp sự cố. Thử lại sau.",
  "bad-file": "Lỗi đồng bộ: file trên Drive không đọc được",
};

function SignInButton({ label }: { label: string }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await startSignIn();
    } catch {
      setBusy(false);
      showToast("Đăng nhập không thành công");
    }
  };
  return (
    <button type="button" class="primary" disabled={busy} onClick={() => void go()}>
      {label}
    </button>
  );
}

export function Account() {
  const status = useSyncStatus();
  const now = useNow(30_000, Date.now);
  const [busy, setBusy] = useState(false);

  const syncNow = async () => {
    await getSyncRunner()?.syncNow();
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await getSyncRunner()?.signOut();
      showToast("Đã đăng xuất. Thẻ vẫn còn trên thiết bị này.");
    } finally {
      setBusy(false);
    }
  };

  const signOutButton = (
    <button type="button" disabled={busy} onClick={() => void signOut()}>
      Đăng xuất
    </button>
  );

  if (status.state === "signed-out") {
    return (
      <div class="account">
        <p class="muted">Đồng bộ thẻ qua Google Drive của bạn</p>
        <div class="row">
          <SignInButton label="Đăng nhập với Google" />
        </div>
      </div>
    );
  }

  if (status.state === "error" && status.error === "reauth") {
    return (
      <div class="account">
        <p class="status-bad" role="status">
          Cần đăng nhập lại để tiếp tục đồng bộ. Thẻ trên thiết bị này vẫn còn nguyên.
        </p>
        <div class="row">
          <SignInButton label="Đăng nhập lại với Google" />
          {signOutButton}
        </div>
      </div>
    );
  }

  let line: string;
  let bad = false;
  if (status.state === "syncing") line = "Đang đồng bộ…";
  else if (status.state === "ok") line = `Đồng bộ lần cuối: ${relativeTime(status.at, now)}`;
  else {
    line = ERROR_TEXT[status.error];
    bad = true;
  }

  return (
    <div class="account">
      <p class="muted">Đã đăng nhập. Thẻ được đồng bộ qua Google Drive của bạn.</p>
      <p class={bad ? "status-bad" : undefined} role="status">
        {line}
      </p>
      <div class="row">
        <button
          type="button"
          class="primary"
          disabled={busy || status.state === "syncing"}
          onClick={() => void syncNow()}
        >
          Đồng bộ ngay
        </button>
        {signOutButton}
      </div>
    </div>
  );
}
