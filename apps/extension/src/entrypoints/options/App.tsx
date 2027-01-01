import { useEffect, useState } from "preact/hooks";
import type { Settings } from "@english-tool/core";
import { applyTheme, I18nProvider, localeOf, sharedStrings, useT } from "@english-tool/ui";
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
    </main>
  );
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    void call({ type: "get-settings" }).then(setSettings);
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
    void call({ type: "save-settings", settings: next }).then(setSettings);
  };

  return (
    <I18nProvider lang={lang}>
      <Page settings={settings} update={update} />
    </I18nProvider>
  );
}
