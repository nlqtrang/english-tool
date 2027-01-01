import { useState } from "preact/hooks";
import {
  exportBackup,
  geminiLookup,
  importBackup,
  isLookupError,
  type DisplayMode,
  type Lang,
  type ThemeSetting,
} from "@english-tool/core";
import {
  IconMonitor,
  IconMoon,
  IconSun,
  sharedStrings,
  translate,
  useLang,
  useT,
  type IconComponent,
} from "@english-tool/ui";
import { GEMINI_KEY, useApp, useData } from "../state/app";
import { shellStrings } from "../ui/strings";
import { showToast } from "../ui/Toast";
import { Account } from "./settings/Account";

const SHORTCUTS: [string, string][] = [
  ["Xem mặt sau", "Space / Enter"],
  ["Chấm điểm Quên / Khó / Nhớ / Dễ", "1 / 2 / 3 / 4"],
  ["Đảo chiều (cả phiên)", "D"],
  ["Đầy đủ / Ngắn gọn (lưu vào cài đặt)", "M"],
  ["Bật/tắt \"Muốn dùng được từ này\"", "P"],
  ["Phát âm", "R"],
  ["Sửa thẻ", "E"],
  ["Trang Thẻ: tìm kiếm", "/"],
  ["Trang Thẻ: di chuyển chọn", "J / K"],
  ["Trang Thẻ: mở thẻ", "Enter"],
  ["Trang sửa thẻ: lưu", "Ctrl+S"],
];

interface KeyStatus {
  ok: boolean;
  text: string;
}

const LANGUAGES: Lang[] = ["vi", "en"];
const THEMES: { theme: ThemeSetting; Icon: IconComponent }[] = [
  { theme: "light", Icon: IconSun },
  { theme: "dark", Icon: IconMoon },
  { theme: "system", Icon: IconMonitor },
];

/** Language and theme apply to the whole app at once (the root re-reads settings on change). */
function AppearanceSection() {
  const app = useApp();
  const { settings } = useData();
  const t = useT(shellStrings);
  const ts = useT(sharedStrings);
  const uiLang = useLang();
  const save = async (patch: { language: Lang } | { theme: ThemeSetting }) => {
    try {
      await app.repo.putSettings({ ...(await app.repo.getSettings()), ...patch });
      app.changed();
      // After a language change, confirm in the new language.
      const lang = "language" in patch ? patch.language : uiLang;
      showToast(translate(shellStrings, lang, "saved"), "ok");
    } catch {
      showToast(ts("error.saveFailed"), "error");
    }
  };
  return (
    <section class="card-section">
      <h2>{t("appearance.title")}</h2>
      <div class="stack">
        <div class="field">
          <span class="field-label" id="set-language">
            {t("appearance.language")}
          </span>
          <div class="seg" role="group" aria-labelledby="set-language">
            {LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                lang={lang}
                aria-pressed={settings.language === lang}
                onClick={() => void save({ language: lang })}
              >
                {t(`language.${lang}`)}
              </button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="field-label" id="set-theme">
            {t("appearance.theme")}
          </span>
          <div class="seg" role="group" aria-labelledby="set-theme">
            {THEMES.map(({ theme, Icon }) => (
              <button
                key={theme}
                type="button"
                aria-pressed={settings.theme === theme}
                onClick={() => void save({ theme })}
              >
                <Icon size={18} />
                {t(`theme.${theme}`)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function DisplaySection() {
  const app = useApp();
  const { settings } = useData();
  const set = async (mode: DisplayMode) => {
    await app.repo.putSettings({ ...(await app.repo.getSettings()), displayMode: mode });
    app.changed();
    showToast("Đã lưu ✓");
  };
  return (
    <section class="card-section">
      <h2>Hiển thị</h2>
      <div class="seg" role="group" aria-label="Chế độ hiển thị">
        <button type="button" aria-pressed={settings.displayMode === "full"} onClick={() => void set("full")}>
          Đầy đủ
        </button>
        <button type="button" aria-pressed={settings.displayMode === "compact"} onClick={() => void set("compact")}>
          Ngắn gọn
        </button>
      </div>
    </section>
  );
}

function GeminiSection() {
  const app = useApp();
  const { geminiKey } = useData();
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async (key: string | null) => {
    if (!key) {
      setStatus({ ok: false, text: "Chưa có key (dùng từ điển miễn phí)" });
      return;
    }
    setBusy(true);
    try {
      await geminiLookup({ text: "hello", context: "" }, key, app.lookupDeps.fetchFn);
      setStatus({ ok: true, text: "Key hoạt động ✓" });
    } catch (e) {
      const kind = isLookupError(e) ? e.kind : "bad-response";
      const text =
        kind === "invalid-key"
          ? "Key không hợp lệ"
          : kind === "quota"
            ? "Key hợp lệ nhưng đã hết quota"
            : kind === "offline"
              ? "Không kết nối được tới Gemini"
              : "Gemini trả về dữ liệu lạ, thử lại sau";
      setStatus({ ok: false, text });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const key = draft.trim();
    if (!key) return;
    await app.kv.set(GEMINI_KEY, key);
    setDraft("");
    app.changed();
    showToast("Đã lưu ✓");
    await check(key);
  };

  const remove = async () => {
    await app.kv.remove(GEMINI_KEY);
    setStatus(null);
    app.changed();
    showToast("Đã xóa key");
  };

  return (
    <section class="card-section">
      <h2>Gemini key</h2>
      <p class="muted">
        Key được lưu trên thiết bị này và đồng bộ qua Google Drive của bạn khi bạn đăng nhập
        {geminiKey ? " (đã có key)" : ""}. Không có key vẫn tra từ được bằng từ điển miễn phí.
      </p>
      <label for="gemini-key">API key</label>
      <input
        id="gemini-key"
        type="password"
        autocomplete="off"
        placeholder={geminiKey ? "••••••••••••" : "Dán key vào đây"}
        value={draft}
        onInput={(e) => setDraft(e.currentTarget.value)}
      />
      <div class="row" style="margin-top:8px">
        <button type="button" class="primary" disabled={!draft.trim()} onClick={() => void save()}>
          Lưu
        </button>
        <button type="button" disabled={busy} onClick={() => void check(geminiKey)}>
          {busy ? "Đang kiểm tra…" : "Kiểm tra"}
        </button>
        {geminiKey ? (
          <button type="button" onClick={() => void remove()}>
            Xóa key
          </button>
        ) : null}
        <a class="btn" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer">
          Lấy key miễn phí
        </a>
      </div>
      {status ? (
        <p class={status.ok ? "status-ok" : "status-bad"} role="status">
          {status.text}
        </p>
      ) : null}
      <ol class="steps">
        <li>Mở trang "Lấy key miễn phí" và đăng nhập bằng tài khoản Google.</li>
        <li>Bấm "Create API key", rồi sao chép key.</li>
        <li>Dán key vào ô trên và bấm Lưu.</li>
      </ol>
    </section>
  );
}

function BackupSection() {
  const app = useApp();
  const [summary, setSummary] = useState<string | null>(null);

  const doExport = async () => {
    const json = await exportBackup(app.repo, app.now());
    const day = new Date(app.now()).toISOString().slice(0, 10);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `english-tool-backup-${day}.json`;
    a.click();
    // Revoking right after click() can cancel the download in Safari.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const doImport = async (file: File) => {
    try {
      const counts = await importBackup(app.repo, await file.text(), app.now());
      app.changed();
      setSummary(`Đã nhập ${counts.cards} thẻ và ${counts.sets} bộ thẻ.`);
      showToast("Đã nhập ✓");
    } catch {
      setSummary(null);
      showToast("Không đọc được file sao lưu");
    }
  };

  return (
    <section class="card-section">
      <h2>Sao lưu</h2>
      <div class="row">
        <button type="button" onClick={() => void doExport()}>
          Xuất
        </button>
        <label class="btn file-btn">
          Nhập
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              if (file) void doImport(file);
              input.value = "";
            }}
          />
        </label>
      </div>
      {summary ? <p role="status">{summary}</p> : null}
    </section>
  );
}

function ShortcutsSection() {
  return (
    <section class="card-section">
      <h2>Phím tắt</h2>
      <table class="keys">
        <thead>
          <tr>
            <th>Thao tác</th>
            <th>Phím</th>
          </tr>
        </thead>
        <tbody>
          {SHORTCUTS.map(([action, key]) => (
            <tr key={action}>
              <td>{action}</td>
              <td>
                <kbd>{key}</kbd>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Settings() {
  return (
    <>
      <h1>Cài đặt</h1>
      <AppearanceSection />
      <DisplaySection />
      <GeminiSection />
      <section class="card-section">
        <h2>Tài khoản Google</h2>
        <Account />
      </section>
      <BackupSection />
      <ShortcutsSection />
    </>
  );
}
