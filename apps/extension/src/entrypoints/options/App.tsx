import { useEffect, useRef, useState } from "preact/hooks";
import { PRIVACY_URL, SETTINGS_KEY, type Settings } from "@english-tool/core";
import { applyTheme, I18nProvider, localeOf, sharedStrings, useT } from "@english-tool/ui";
import { UpdateBanner } from "../../ui/UpdateBanner";
import { AccountSection } from "./AccountSection";
import { AppearanceSection } from "./AppearanceSection";
import { BackupSection } from "./BackupSection";
import { call } from "./call";
import { GeminiSection } from "./GeminiSection";
import { DisplaySection, LookupSection, type UpdateSettings } from "./LookupSection";
import { SetsSection } from "./SetsSection";
import { optionsStrings } from "./strings";

function Page({ settings, update }: { settings: Settings | null; update: UpdateSettings }) {
  const t = useT(optionsStrings);
  const ts = useT(sharedStrings);

  useEffect(() => {
    document.title = t("page.docTitle");
  }, [t]);

  return (
    <main class="stack page-main">
      <header class="stack">
        <h1>{t("page.title")}</h1>
      </header>
      <UpdateBanner />
      <AccountSection />
      <GeminiSection />
      {settings ? (
        <>
          <LookupSection settings={settings} update={update} />
          <DisplaySection settings={settings} update={update} />
          <AppearanceSection settings={settings} update={update} />
          <SetsSection settings={settings} update={update} />
        </>
      ) : (
        <p class="muted">{ts("state.loading")}</p>
      )}
      <BackupSection />
      <footer class="small">
        {/* Fixed URL from core config. */}
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer noopener">
          {ts("common.privacy")}
        </a>
      </footer>
    </main>
  );
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  // Only the newest request's answer is applied, so a slow reply never reverts a newer choice.
  const latest = useRef(0);
  const request = (p: Promise<Settings>) => {
    const seq = ++latest.current;
    void p.then((s) => {
      if (seq === latest.current) setSettings(s);
    });
  };

  useEffect(() => {
    const load = () => request(call({ type: "get-settings" }));
    load();
    // A change from a sync or another options tab applies live (language, theme and the rest).
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && SETTINGS_KEY in changes) load();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, []);

  const theme = settings?.theme ?? "system";
  const lang = settings?.language ?? "vi";
  // Theme applies live; the previous subscription is dropped before the next is made.
  useEffect(() => applyTheme(document.documentElement, theme), [theme]);
  useEffect(() => {
    document.documentElement.lang = localeOf(lang);
  }, [lang]);

  const update: UpdateSettings = (patch) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    request(call({ type: "save-settings", settings: next }));
  };

  return (
    <I18nProvider lang={lang}>
      <Page settings={settings} update={update} />
    </I18nProvider>
  );
}
