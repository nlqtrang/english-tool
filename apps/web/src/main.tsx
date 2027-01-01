import "./zod-config";
// Base styles first so page stylesheets (imported by the pages below) can override them.
import "./ui/styles.css";
import { render } from "preact";
import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { DEFAULT_SETTINGS, type Settings as SettingsValue } from "@english-tool/core";
import { I18nProvider, applyTheme, localeOf } from "@english-tool/ui";
import { startBackground } from "./background";
import { Add } from "./pages/Add";
import { CardEdit } from "./pages/CardEdit";
import { Cards } from "./pages/Cards";
import { Review } from "./pages/Review";
import { Sets } from "./pages/Sets";
import { Settings } from "./pages/Settings";
import { useRoute } from "./router";
import { AppContext, createApp, type App } from "./state/app";
import { Layout } from "./ui/Layout";

function Page() {
  const route = useRoute();
  switch (route.page) {
    case "review":
      return <Layout route={route}><Review filter={route.filter} /></Layout>;
    case "cards":
      return <Layout route={route}><Cards /></Layout>;
    case "card":
      return <Layout route={route}><CardEdit id={route.id} /></Layout>;
    case "add":
      return <Layout route={route}><Add /></Layout>;
    case "sets":
      return <Layout route={route}><Sets /></Layout>;
    case "settings":
      return <Layout route={route}><Settings /></Layout>;
  }
}

async function readSettings(app: App): Promise<SettingsValue> {
  try {
    return await app.repo.getSettings();
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * Current settings, re-read after every data change: local saves and `app.changed()` in this tab,
 * and remote changes broadcast by other tabs (including a sync run by another tab).
 */
function useSettings(app: App, initial: SettingsValue): SettingsValue {
  const [settings, setSettings] = useState(initial);
  useEffect(() => {
    let latest = 0;
    return app.subscribeData(() => {
      const seq = ++latest;
      void readSettings(app).then((s) => {
        if (seq === latest) setSettings(s);
      });
    });
  }, [app]);
  return settings;
}

function Root({ app, initial }: { app: App; initial: SettingsValue }) {
  const { language, theme } = useSettings(app, initial);
  const root = document.documentElement;
  // Layout effects run before paint, so a theme or language change never shows a stale frame.
  useLayoutEffect(() => applyTheme(root, theme), [root, theme]);
  useLayoutEffect(() => {
    root.lang = localeOf(language);
  }, [root, language]);
  return (
    <AppContext.Provider value={app}>
      <I18nProvider lang={language}>
        <Page />
      </I18nProvider>
    </AppContext.Provider>
  );
}

async function main() {
  const root = document.getElementById("app");
  if (!root) return;
  const app = await createApp();
  // Read before the first render so the stored language and theme are used from the start.
  const initial = await readSettings(app);
  render(<Root app={app} initial={initial} />, root);
  startBackground(app);
}

void main();
