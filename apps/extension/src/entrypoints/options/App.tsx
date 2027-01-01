import { useEffect, useRef, useState } from "preact/hooks";
import type { CardSet, DisplayMode, LookupTrigger, Settings, SyncErrorKind } from "@english-tool/core";
import {
  isErrorResponse,
  MAX_IMPORT_CHARS,
  send,
  type AuthStatus,
  type GeminiStatus,
  type Request,
  type ResponseOf,
} from "../../messages";

const API_KEY_URL = "https://aistudio.google.com/app/apikey";

/** Sends a request and throws on an error response, so callers get the success type. */
async function call<R extends Request>(req: R): Promise<Exclude<ResponseOf<R>, { error: unknown }>> {
  const res = await send(req);
  if (isErrorResponse(res)) throw new Error(res.error);
  return res as Exclude<ResponseOf<R>, { error: unknown }>;
}

const GEMINI_STATUS_TEXT: Record<GeminiStatus, { text: string; tone: "ok" | "warn" | "danger" }> = {
  ok: { text: "✓ Key hoạt động. Tra từ sẽ dùng Gemini.", tone: "ok" },
  "no-key": { text: "Chưa có key — đang dùng bản dịch cơ bản.", tone: "warn" },
  "invalid-key": { text: "✗ Key không hợp lệ. Kiểm tra lại và dán lại key.", tone: "danger" },
  quota: { text: "Key đúng nhưng đã hết lượt miễn phí tạm thời. Thử lại sau.", tone: "warn" },
  offline: { text: "Không kết nối được tới Gemini. Kiểm tra mạng rồi bấm Kiểm tra lại.", tone: "warn" },
  "bad-response": { text: "Gemini trả về kết quả lạ. Thử lại sau.", tone: "warn" },
};

const SYNC_ERROR_TEXT: Record<SyncErrorKind, string> = {
  "signed-out": "Chưa đăng nhập",
  reauth: "Cần đăng nhập lại",
  offline: "Lỗi đồng bộ: không có kết nối mạng. Sẽ thử lại sau.",
  "drive-error": "Lỗi đồng bộ: Google Drive đang gặp sự cố. Thử lại sau.",
  "bad-file": "Lỗi đồng bộ: file trên Drive không đọc được",
};

/** How often the open options page re-reads the sync status (background syncs run on alarms). */
const STATUS_POLL_MS = 15_000;

function relativeTime(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "vừa xong";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.floor(h / 24)} ngày trước`;
}

type AccountBusy = "sign-in" | "sign-out" | "sync" | null;

function AccountSection() {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [busy, setBusy] = useState<AccountBusy>(null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "danger" } | null>(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const refresh = () => {
      setNow(Date.now());
      void call({ type: "auth-status" })
        .then(setStatus)
        .catch(() => undefined);
    };
    refresh();
    const id = setInterval(refresh, STATUS_POLL_MS);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const act = async (kind: Exclude<AccountBusy, null>) => {
    setBusy(kind);
    setMessage(null);
    try {
      const next = await call({ type: kind === "sync" ? "sync-now" : kind });
      setStatus(next);
      if (kind === "sign-in" && !next.signedIn) setMessage({ text: "Đăng nhập không thành công.", tone: "danger" });
      if (kind === "sign-out") setMessage({ text: "Đã đăng xuất. Thẻ vẫn còn trên máy này.", tone: "ok" });
    } catch {
      setMessage({ text: "Có lỗi xảy ra. Thử lại sau.", tone: "danger" });
    } finally {
      setNow(Date.now());
      setBusy(null);
    }
  };

  const signInButton = (label: string) => (
    <button type="button" class="btn btn-primary" disabled={busy !== null} onClick={() => void act("sign-in")}>
      {busy === "sign-in" ? "Đang đăng nhập…" : label}
    </button>
  );
  const signOutButton = (
    <button type="button" class="btn" disabled={busy !== null} onClick={() => void act("sign-out")}>
      Đăng xuất
    </button>
  );

  let body;
  if (!status) {
    body = <p class="muted">Đang tải…</p>;
  } else if (status.lastError === "reauth") {
    body = (
      <>
        <p class="danger" role="status">
          <b>Cần đăng nhập lại</b> để tiếp tục đồng bộ. Thẻ trên máy này vẫn còn nguyên.
        </p>
        <div class="row">
          {signInButton("Đăng nhập lại")}
          {status.signedIn ? signOutButton : null}
        </div>
      </>
    );
  } else if (!status.signedIn) {
    body = (
      <>
        <p class="muted">
          Đăng nhập để đồng bộ thẻ với ứng dụng ôn tập (máy tính và điện thoại) qua Google Drive của bạn. Dữ liệu nằm
          trong thư mục ẩn của ứng dụng trên Drive, chỉ English Tool đọc được.
        </p>
        <div class="row">{signInButton("Đăng nhập")}</div>
      </>
    );
  } else {
    let line: string;
    let tone: "muted" | "danger" = "muted";
    if (busy === "sync") line = "Đang đồng bộ…";
    else if (status.lastError) {
      line = SYNC_ERROR_TEXT[status.lastError];
      tone = "danger";
    } else if (status.lastSyncAt !== null) line = `Đồng bộ lần cuối: ${relativeTime(status.lastSyncAt, now)}`;
    else line = "Chưa đồng bộ lần nào.";
    body = (
      <>
        <p>Đã đăng nhập. Thẻ được đồng bộ qua Google Drive của bạn.</p>
        <p class={`small ${tone}`} role="status" aria-live="polite">
          {line}
          {status.lastError && status.lastSyncAt !== null ? (
            <span class="muted"> · Lần cuối thành công: {relativeTime(status.lastSyncAt, now)}</span>
          ) : null}
        </p>
        <div class="row">
          <button type="button" class="btn btn-primary" disabled={busy !== null} onClick={() => void act("sync")}>
            Đồng bộ ngay
          </button>
          {signOutButton}
        </div>
      </>
    );
  }

  return (
    <section class="card stack" aria-labelledby="sec-account">
      <h2 id="sec-account">Tài khoản Google</h2>
      {body}
      {message ? (
        <p class={`small ${message.tone}`} role="status">
          {message.text}
        </p>
      ) : null}
    </section>
  );
}

function GeminiSection() {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<GeminiStatus | "checking" | null>(null);

  useEffect(() => {
    void call({ type: "get-gemini-status" }).then((r) => {
      setHasKey(r.hasKey);
      if (r.hasKey) {
        setStatus("checking");
        void call({ type: "test-gemini" }).then((t) => setStatus(t.status));
      } else setStatus("no-key");
    });
  }, []);

  const saveKey = async (key: string) => {
    setStatus("checking");
    const r = await call({ type: "set-gemini-key", key }).catch(() => ({ status: "bad-response" as const }));
    setStatus(r.status);
    setHasKey(key.trim() !== "");
    setDraft("");
  };

  const shown = status && status !== "checking" ? GEMINI_STATUS_TEXT[status] : null;

  return (
    <section class="card stack" aria-labelledby="sec-gemini">
      <h2 id="sec-gemini">Gemini key</h2>
      <p class="muted">
        Gemini cho nghĩa theo ngữ cảnh, từ đồng nghĩa theo sắc thái và ví dụ. Key miễn phí, là của riêng bạn và chỉ lưu
        trong trình duyệt này.
      </p>
      <ol class="small">
        <li>
          Mở{" "}
          <a href={API_KEY_URL} target="_blank" rel="noreferrer noopener">
            Google AI Studio
          </a>{" "}
          và đăng nhập tài khoản Google.
        </li>
        <li>
          Bấm <b>Create API key</b>, rồi sao chép key.
        </li>
        <li>
          Dán vào ô dưới đây và bấm <b>Lưu</b>.
        </li>
      </ol>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) void saveKey(draft);
        }}
      >
        <label class="sr-only" for="gemini-key">
          Gemini API key
        </label>
        <input
          id="gemini-key"
          class="input"
          style={{ flex: "1 1 260px" }}
          type="password"
          autocomplete="off"
          spellcheck={false}
          placeholder={hasKey ? "•••••••• (đã lưu — dán key mới để thay)" : "Dán key vào đây"}
          value={draft}
          onInput={(e) => setDraft(e.currentTarget.value)}
        />
        <button class="btn btn-primary" type="submit" disabled={!draft.trim() || status === "checking"}>
          Lưu
        </button>
        {/* Only for first-time setup; the 3-step guide above keeps the link once a key exists. */}
        {hasKey === false ? (
          <a class="btn" href={API_KEY_URL} target="_blank" rel="noreferrer noopener">
            Lấy key miễn phí
          </a>
        ) : null}
      </form>
      <div class="row small" role="status" aria-live="polite">
        {status === "checking" ? <span class="muted">Đang kiểm tra key…</span> : null}
        {shown ? <span class={shown.tone}>{shown.text}</span> : null}
        {hasKey && status !== "checking" ? (
          <>
            <button type="button" class="btn-link" onClick={() => void call({ type: "test-gemini" }).then((t) => setStatus(t.status))}>
              Kiểm tra lại
            </button>
            <button type="button" class="btn-link danger" onClick={() => void saveKey("")}>
              Xoá key
            </button>
          </>
        ) : null}
      </div>
    </section>
  );
}

function Choice<T extends string>(props: { name: string; value: T; current: T; onPick: (v: T) => void; title: string; hint?: string }) {
  return (
    <label class="choice">
      <input type="radio" name={props.name} checked={props.current === props.value} onChange={() => props.onPick(props.value)} />
      <span>
        <b>{props.title}</b>
        {props.hint ? <span class="muted small" style={{ display: "block" }}>{props.hint}</span> : null}
      </span>
    </label>
  );
}

function useShortcuts(): Record<string, string> {
  const [map, setMap] = useState<Record<string, string>>({});
  useEffect(() => {
    void browser.commands.getAll().then((cmds) => {
      setMap(Object.fromEntries(cmds.map((c) => [c.name ?? "", c.shortcut || "chưa đặt"])));
    });
  }, []);
  return map;
}

function LookupSection({ settings, update }: { settings: Settings; update: (s: Partial<Settings>) => void }) {
  const keys = useShortcuts();
  const pick = (v: LookupTrigger) => update({ lookupTrigger: v });
  return (
    <section class="card stack" aria-labelledby="sec-lookup">
      <h2 id="sec-lookup">Tra từ</h2>
      <div class="stack" role="radiogroup" aria-labelledby="sec-lookup">
        <Choice name="trigger" value="auto" current={settings.lookupTrigger} onPick={pick} title="Bôi đen là hiện nghĩa" />
        <Choice
          name="trigger"
          value="shortcut"
          current={settings.lookupTrigger}
          onPick={pick}
          title="Bôi đen rồi nhấn phím tắt"
          hint="Bôi đen chỉ hiện một nút nhỏ; bấm nút hoặc phím tắt tra từ để xem nghĩa."
        />
      </div>
      <p class="small">
        Phím tắt: tra từ <kbd>{keys["lookup-selection"] ?? "…"}</kbd> · lưu ngay <kbd>{keys["save-selection"] ?? "…"}</kbd> · trong
        popup: <kbd>S</kbd> lưu, <kbd>F</kbd> đầy đủ/ngắn gọn, <kbd>P</kbd> muốn dùng được từ này, <kbd>Esc</kbd> đóng.{" "}
        <button type="button" class="btn-link" onClick={() => void browser.tabs.create({ url: "chrome://extensions/shortcuts" })}>
          Đổi phím tắt
        </button>
      </p>
    </section>
  );
}

function DisplaySection({ settings, update }: { settings: Settings; update: (s: Partial<Settings>) => void }) {
  const pick = (v: DisplayMode) => update({ displayMode: v });
  return (
    <section class="card stack" aria-labelledby="sec-display">
      <h2 id="sec-display">Hiển thị</h2>
      <div class="stack" role="radiogroup" aria-labelledby="sec-display">
        <Choice
          name="mode"
          value="full"
          current={settings.displayMode}
          onPick={pick}
          title="Đầy đủ"
          hint="Nghĩa, định nghĩa, câu gốc, đồng nghĩa theo sắc thái, ví dụ."
        />
        <Choice name="mode" value="compact" current={settings.displayMode} onPick={pick} title="Ngắn gọn" hint="Chỉ từ và nghĩa tiếng Việt." />
      </div>
      <p class="muted small">
        Trong popup có thể đổi tạm bằng phím <kbd>F</kbd>.
      </p>
    </section>
  );
}

function SetRow({ set, active, onActivate, onChanged }: { set: CardSet; active: boolean; onActivate: () => void; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(set.name);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  const rename = async () => {
    if (name.trim() && name.trim() !== set.name) await call({ type: "rename-set", id: set.id, name });
    setEditing(false);
    onChanged();
  };
  const remove = async () => {
    if (!confirm(`Xoá bộ “${set.name}”? Các thẻ vẫn còn, chỉ không thuộc bộ này nữa.`)) return;
    await call({ type: "delete-set", id: set.id });
    onChanged();
  };

  return (
    <li class="row" style={{ justifyContent: "space-between", padding: "6px 0", borderTop: "1px solid var(--border)" }}>
      {editing ? (
        <form
          class="row"
          style={{ flex: 1 }}
          onSubmit={(e) => {
            e.preventDefault();
            void rename();
          }}
        >
          <label class="sr-only" for={`rename-${set.id}`}>
            Tên mới
          </label>
          <input
            id={`rename-${set.id}`}
            ref={input}
            class="input"
            style={{ flex: 1 }}
            maxLength={60}
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
          />
          <button class="btn btn-primary" type="submit">
            Lưu
          </button>
        </form>
      ) : (
        <label class="row" style={{ flex: 1, cursor: "pointer" }}>
          <input type="radio" name="active-set" checked={active} onChange={onActivate} />
          <span>{set.name}</span>
          {active ? <span class="muted small">(bộ đang dùng)</span> : null}
        </label>
      )}
      {editing ? null : (
        <span class="row">
          <button type="button" class="btn" onClick={() => setEditing(true)}>
            Đổi tên
          </button>
          <button type="button" class="btn btn-danger" onClick={() => void remove()}>
            Xoá
          </button>
        </span>
      )}
    </li>
  );
}

function SetsSection({ settings, update }: { settings: Settings; update: (s: Partial<Settings>) => void }) {
  const [sets, setSets] = useState<CardSet[]>([]);
  const [name, setName] = useState("");
  const reload = () => void call({ type: "list-sets" }).then(setSets);
  useEffect(reload, []);

  const create = async () => {
    if (!name.trim()) return;
    const set = await call({ type: "create-set", name });
    setName("");
    reload();
    if (settings.activeSetId === null) update({ activeSetId: set.id });
  };

  return (
    <section class="card stack" aria-labelledby="sec-sets">
      <h2 id="sec-sets">Bộ thẻ</h2>
      <p class="muted">
        Mọi thẻ nằm chung một kho. Bộ thẻ là nhãn do bạn đặt (ví dụ “IELTS”, “Sách đang đọc”). Thẻ mới lưu sẽ tự vào
        <b> bộ đang dùng</b>.
      </p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        <li class="row" style={{ padding: "6px 0" }}>
          <label class="row" style={{ cursor: "pointer" }}>
            <input type="radio" name="active-set" checked={settings.activeSetId === null} onChange={() => update({ activeSetId: null })} />
            <span>Không dùng bộ nào</span>
          </label>
        </li>
        {sets.map((s) => (
          <SetRow
            key={s.id}
            set={s}
            active={settings.activeSetId === s.id}
            onActivate={() => update({ activeSetId: s.id })}
            onChanged={() => {
              reload();
              // A deleted active set is cleared in the background; re-read settings.
              void call({ type: "get-settings" }).then((fresh) => update(fresh));
            }}
          />
        ))}
      </ul>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label class="sr-only" for="new-set">
          Tên bộ mới
        </label>
        <input
          id="new-set"
          class="input"
          style={{ flex: "1 1 200px" }}
          maxLength={60}
          placeholder="Tên bộ mới"
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button class="btn" type="submit" disabled={!name.trim()}>
          Tạo bộ
        </button>
      </form>
    </section>
  );
}

function BackupSection() {
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "danger" } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    const { json, fileName } = await call({ type: "export" });
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ text: `Đã xuất ${fileName}.`, tone: "ok" });
  };

  const doImport = async (f: File) => {
    if (f.size > MAX_IMPORT_CHARS) {
      setMessage({ text: "File quá lớn.", tone: "danger" });
      return;
    }
    const res = await send({ type: "import", json: await f.text() });
    setMessage(
      isErrorResponse(res)
        ? { text: "File không hợp lệ — cần file .json xuất từ English Tool.", tone: "danger" }
        : { text: `Đã nhập: ${res.cards} thẻ, ${res.sets} bộ được thêm hoặc cập nhật.`, tone: "ok" },
    );
  };

  return (
    <section class="card stack" aria-labelledby="sec-backup">
      <h2 id="sec-backup">Sao lưu</h2>
      <p class="muted">
        Xuất toàn bộ thẻ, bộ thẻ và cài đặt ra một file. Nhập lại sẽ gộp theo từng thẻ — bản nào sửa sau cùng được giữ.
      </p>
      <div class="row">
        <button type="button" class="btn" onClick={() => void doExport()}>
          Xuất file .json
        </button>
        <button type="button" class="btn" onClick={() => file.current?.click()}>
          Nhập file .json
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (f) void doImport(f);
          }}
        />
      </div>
      {message ? (
        <p class={`small ${message.tone}`} role="status">
          {message.text}
        </p>
      ) : null}
    </section>
  );
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    void call({ type: "get-settings" }).then(setSettings);
  }, []);

  const update = (patch: Partial<Settings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    void call({ type: "save-settings", settings: next }).then(setSettings);
  };

  return (
    <main class="stack" style={{ maxWidth: "720px", margin: "0 auto", padding: "24px 16px 48px" }}>
      <header class="stack">
        <h1>English Tool — Cài đặt</h1>
      </header>
      <AccountSection />
      <GeminiSection />
      {settings ? (
        <>
          <LookupSection settings={settings} update={update} />
          <DisplaySection settings={settings} update={update} />
          <SetsSection settings={settings} update={update} />
        </>
      ) : (
        <p class="muted">Đang tải…</p>
      )}
      <BackupSection />
    </main>
  );
}
