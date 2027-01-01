import { useRef, useState } from "preact/hooks";
import {
  BackupTooNewError,
  exportBackup,
  geminiLookup,
  importBackup,
  isLookupError,
  type DisplayMode,
  type Lang,
  type LookupTrigger,
  type Settings as SettingsValue,
  type ThemeSetting,
} from "@english-tool/core";
import {
  IconAlert,
  IconCards,
  IconCheck,
  IconDownload,
  IconExternal,
  IconGlobe,
  IconInfo,
  IconKey,
  IconMonitor,
  IconMoon,
  IconSearch,
  IconSun,
  IconUpload,
  IconWarning,
  sharedStrings,
  translate,
  useLang,
  useT,
  type IconComponent,
} from "@english-tool/ui";
import { GEMINI_KEY, useApp, useData } from "../state/app";
import { shellStrings } from "../ui/strings";
import { showToast } from "../ui/Toast";
import { ACCOUNT_KEYS, Account } from "./settings/Account";
import { Choices, SectionHead } from "./settings/parts";
import { settingsStrings, type SettingsKey } from "./settings/strings";
import "./settings/settings.css";

type SettingsPatch = Partial<SettingsValue>;

/**
 * Every settings change goes through `updateSettings` (read-modify-write under the cross-tab
 * write lock). A language change confirms in the new language.
 */
function useSaveSettings(): (patch: SettingsPatch) => Promise<void> {
  const app = useApp();
  const lang = useLang();
  const ts = useT(sharedStrings);
  return async (patch) => {
    try {
      await app.updateSettings(patch);
      showToast(translate(shellStrings, patch.language ?? lang, "saved"), "ok");
    } catch {
      showToast(ts("error.saveFailed"), "error");
    }
  };
}

type KeyCheck = "ok" | "noKey" | "invalidKey" | "quota" | "offline" | "badResponse";

const CHECK_TONE: Record<KeyCheck, "ok" | "warn" | "error"> = {
  ok: "ok",
  noKey: "warn",
  invalidKey: "error",
  quota: "warn",
  offline: "error",
  badResponse: "error",
};

function GeminiSection({ geminiKey }: { geminiKey: string | null }) {
  const app = useApp();
  const t = useT(settingsStrings);
  const ts = useT(sharedStrings);
  const [draft, setDraft] = useState("");
  const [check, setCheck] = useState<KeyCheck | null>(null);
  const [checking, setChecking] = useState(false);

  const runCheck = async (key: string | null) => {
    if (!key) {
      setCheck("noKey");
      return;
    }
    setChecking(true);
    try {
      await geminiLookup({ text: "hello", context: "" }, key, app.lookupDeps.fetchFn);
      setCheck("ok");
    } catch (e) {
      const kind = isLookupError(e) ? e.kind : "bad-response";
      setCheck(kind === "invalid-key" ? "invalidKey" : kind === "quota" ? "quota" : kind === "offline" ? "offline" : "badResponse");
    } finally {
      setChecking(false);
    }
  };

  // Sync applies a remote key with a compare-and-set under the write lock: key writes take it too.
  const save = async () => {
    const key = draft.trim();
    if (!key) return;
    try {
      await app.withWriteLock(() => app.kv.set(GEMINI_KEY, key));
    } catch {
      showToast(ts("error.saveFailed"), "error");
      return;
    }
    setDraft("");
    app.changed();
    showToast(t("gemini.saved"), "ok");
    await runCheck(key);
  };

  const remove = async () => {
    try {
      await app.withWriteLock(() => app.kv.remove(GEMINI_KEY));
    } catch {
      showToast(ts("error.saveFailed"), "error");
      return;
    }
    setCheck(null);
    app.changed();
    showToast(t("gemini.removed"), "ok");
  };

  const tone = check ? CHECK_TONE[check] : null;
  const ToneIcon = tone === "ok" ? IconCheck : tone === "warn" ? IconWarning : IconAlert;

  return (
    <section class="surface set-section" aria-labelledby="set-gemini">
      <SectionHead id="set-gemini" Icon={IconKey} title={t("gemini.title")} intro={t("gemini.intro")}>
        <span class={geminiKey ? "chip chip-ok set-head-chip" : "chip set-head-chip"}>
          {geminiKey ? t("gemini.hasKey") : t("gemini.noKey")}
        </span>
      </SectionHead>
      <form
        class="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div class="field">
          <label class="field-label" for="gemini-key">
            {t("gemini.keyLabel")}
          </label>
          <input
            id="gemini-key"
            type="password"
            autocomplete="off"
            spellcheck={false}
            placeholder={geminiKey ? t("gemini.placeholderSaved") : t("gemini.placeholderNew")}
            value={draft}
            onInput={(e) => setDraft(e.currentTarget.value)}
          />
          <p class="field-hint">{t("gemini.storage")}</p>
        </div>
        <div class="row">
          <button type="submit" class="btn-primary" disabled={!draft.trim()}>
            {ts("action.save")}
            <kbd class="kbd-hint" aria-hidden="true">
              Enter
            </kbd>
          </button>
          <button type="button" disabled={checking} onClick={() => void runCheck(geminiKey)}>
            {checking ? t("gemini.checking") : t("gemini.check")}
          </button>
          {geminiKey ? (
            <button type="button" class="btn-danger" onClick={() => void remove()}>
              {t("gemini.remove")}
            </button>
          ) : null}
          <a class="btn btn-ghost" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer">
            {t("gemini.getKey")}
            <IconExternal size={16} />
          </a>
        </div>
      </form>
      {check && tone ? (
        <div class={`notice notice-${tone}`} role="status">
          <ToneIcon />
          <p>{t(`gemini.status.${check}`)}</p>
        </div>
      ) : null}
      <details class="set-details" open={!geminiKey}>
        <summary>{t("gemini.stepsTitle")}</summary>
        <ol class="set-steps">
          <li>{t("gemini.step1")}</li>
          <li>{t("gemini.step2")}</li>
          <li>{t("gemini.step3")}</li>
        </ol>
      </details>
    </section>
  );
}

function DisplaySection({ settings }: { settings: SettingsValue }) {
  const t = useT(settingsStrings);
  const save = useSaveSettings();
  const pick = (displayMode: DisplayMode) => {
    if (displayMode !== settings.displayMode) void save({ displayMode });
  };
  return (
    <section class="surface set-section" aria-labelledby="set-display">
      <SectionHead id="set-display" Icon={IconCards} title={t("display.title")} intro={t("display.intro")} />
      <Choices
        labelledBy="set-display"
        current={settings.displayMode}
        onPick={pick}
        options={[
          { value: "full", title: t("display.full"), hint: t("display.fullHint") },
          { value: "compact", title: t("display.compact"), hint: t("display.compactHint") },
        ]}
      />
    </section>
  );
}

function LookupSection({ settings }: { settings: SettingsValue }) {
  const t = useT(settingsStrings);
  const save = useSaveSettings();
  const pick = (lookupTrigger: LookupTrigger) => {
    if (lookupTrigger !== settings.lookupTrigger) void save({ lookupTrigger });
  };
  return (
    <section class="surface set-section" aria-labelledby="set-lookup">
      <SectionHead id="set-lookup" Icon={IconSearch} title={t("lookup.title")} intro={t("lookup.intro")} />
      <Choices
        labelledBy="set-lookup"
        current={settings.lookupTrigger}
        onPick={pick}
        options={[
          { value: "auto", title: t("lookup.auto"), hint: t("lookup.autoHint") },
          { value: "shortcut", title: t("lookup.shortcut"), hint: t("lookup.shortcutHint") },
        ]}
      />
    </section>
  );
}

const LANGUAGES: Lang[] = ["vi", "en"];
const THEMES: { theme: ThemeSetting; Icon: IconComponent }[] = [
  { theme: "light", Icon: IconSun },
  { theme: "dark", Icon: IconMoon },
  { theme: "system", Icon: IconMonitor },
];

/** Language and theme apply to the whole app at once (the root re-reads settings on change). */
function AppearanceSection({ settings }: { settings: SettingsValue }) {
  const t = useT(shellStrings);
  const ts = useT(settingsStrings);
  const save = useSaveSettings();
  return (
    <section class="surface set-section" aria-labelledby="set-appearance">
      <SectionHead id="set-appearance" Icon={IconGlobe} title={t("appearance.title")} intro={ts("appearance.intro")} />
      <div class="set-appearance">
        <div class="field">
          <span class="field-label" id="set-language">
            {t("appearance.language")}
          </span>
          <div class="seg" role="group" aria-labelledby="set-language">
            {LANGUAGES.map((language) => (
              <button
                key={language}
                type="button"
                lang={language}
                aria-pressed={settings.language === language}
                onClick={() => {
                  if (language !== settings.language) void save({ language });
                }}
              >
                {t(`language.${language}`)}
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
                onClick={() => {
                  if (theme !== settings.theme) void save({ theme });
                }}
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

type BackupMessage = { tone: "ok"; cards: number; sets: number } | { tone: "error"; tooNew: boolean };

function BackupSection() {
  const app = useApp();
  const t = useT(settingsStrings);
  const ts = useT(sharedStrings);
  const [message, setMessage] = useState<BackupMessage | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    try {
      const json = await exportBackup(app.repo, app.now());
      const day = new Date(app.now()).toISOString().slice(0, 10);
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `english-tool-backup-${day}.json`;
      a.click();
      // Revoking right after click() can cancel the download in Safari.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      showToast(t("backup.exportFailed"), "error");
    }
  };

  // importBackup merges cards and sets only; it does not apply the file's settings.
  const doImport = async (file: File) => {
    try {
      const counts = await importBackup(app.repo, await file.text(), app.now());
      app.changed();
      setMessage({ tone: "ok", ...counts });
      showToast(t("backup.importedToast"), "ok");
    } catch (e) {
      setMessage({ tone: "error", tooNew: e instanceof BackupTooNewError });
    }
  };

  return (
    <section class="surface set-section" aria-labelledby="set-backup">
      <SectionHead id="set-backup" Icon={IconDownload} title={t("backup.title")} intro={t("backup.intro")} />
      <div class="row">
        <button type="button" onClick={() => void doExport()}>
          <IconDownload size={18} />
          {t("backup.export")}
        </button>
        <button type="button" onClick={() => fileInput.current?.click()}>
          <IconUpload size={18} />
          {t("backup.import")}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            input.value = "";
            if (file) void doImport(file);
          }}
        />
      </div>
      {message ? (
        <div class={`notice notice-${message.tone}`} role="status">
          {message.tone === "ok" ? <IconCheck /> : <IconAlert />}
          <p>
            {message.tone === "ok"
              ? t("backup.imported", { cards: message.cards, sets: message.sets })
              : message.tooNew
                ? ts("backup.tooNewWeb")
                : t("backup.invalid")}
          </p>
        </div>
      ) : null}
    </section>
  );
}

const SHORTCUT_GROUPS: { title: SettingsKey; rows: [SettingsKey, string][] }[] = [
  {
    title: "keys.group.review",
    rows: [
      ["keys.flip", "Space / Enter"],
      ["keys.rate", "1 / 2 / 3 / 4"],
      ["keys.direction", "D"],
      ["keys.mode", "M"],
      ["keys.want", "P"],
      ["keys.speak", "R"],
      ["keys.edit", "E"],
      ["keys.end", "Esc"],
      ["keys.skip", "S"],
    ],
  },
  {
    title: "keys.group.cards",
    rows: [
      ["keys.search", "/"],
      ["keys.move", "J / K"],
      ["keys.open", "Enter"],
    ],
  },
  {
    title: "keys.group.cardEdit",
    rows: [
      ["keys.save", "Ctrl+S"],
      ["keys.deleteCard", "D / Delete"],
      ["keys.back", "Esc"],
    ],
  },
  {
    title: "keys.group.add",
    rows: [
      ["keys.lookup", "Enter"],
      ["keys.saveCard", "Ctrl+S / Ctrl+Enter"],
    ],
  },
  {
    title: "keys.group.sets",
    rows: [
      ["keys.newSet", "N"],
      ["keys.move", "J / K"],
      ["keys.renameSet", "R"],
      ["keys.deleteSet", "D"],
    ],
  },
  {
    title: "keys.group.account",
    rows: [
      ["keys.signIn", ACCOUNT_KEYS.signIn.label],
      ["keys.syncNow", ACCOUNT_KEYS.syncNow.label],
      ["keys.signOut", ACCOUNT_KEYS.signOut.label],
    ],
  },
];

function ShortcutsSection() {
  const t = useT(settingsStrings);
  return (
    <section class="surface set-section" aria-labelledby="set-keys">
      <SectionHead id="set-keys" Icon={IconInfo} title={t("keys.title")} intro={t("keys.intro")} />
      <div class="set-keys">
        {SHORTCUT_GROUPS.map((group) => (
          <table key={group.title} class="set-keys-table">
            <caption>{t(group.title)}</caption>
            <thead class="sr-only">
              <tr>
                <th scope="col">{t("keys.action")}</th>
                <th scope="col">{t("keys.key")}</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map(([action, key]) => (
                <tr key={action}>
                  <td>{t(action)}</td>
                  <td>
                    <kbd>{key}</kbd>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </section>
  );
}

export function Settings() {
  const t = useT(settingsStrings);
  const ts = useT(sharedStrings);
  const { settings, geminiKey, ready, error } = useData();

  let dataSections;
  if (!ready && error) {
    dataSections = (
      <div class="surface state state-error" role="alert">
        <span class="state-icon">
          <IconAlert size={28} />
        </span>
        <p class="state-title">{t("load.error")}</p>
        <div class="state-actions">
          <button type="button" onClick={() => location.reload()}>
            {t("load.reload")}
          </button>
        </div>
      </div>
    );
  } else if (!ready) {
    dataSections = (
      <div class="surface state state-loading" role="status">
        <span class="spinner" aria-hidden="true" />
        <p class="state-text">{ts("state.loading")}</p>
      </div>
    );
  } else {
    dataSections = (
      <>
        {error ? (
          <div class="notice notice-error" role="alert">
            <IconAlert />
            <p>{t("load.errorKept")}</p>
          </div>
        ) : null}
        <GeminiSection geminiKey={geminiKey} />
        <DisplaySection settings={settings} />
        <LookupSection settings={settings} />
        <AppearanceSection settings={settings} />
      </>
    );
  }

  return (
    <div class="settings">
      <h1>{t("page.title")}</h1>
      <div class="stack-lg">
        <Account />
        {dataSections}
        <BackupSection />
        <ShortcutsSection />
      </div>
    </div>
  );
}
