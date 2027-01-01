import type { Lang, Settings, ThemeSetting } from "@english-tool/core";
import { useT } from "@english-tool/ui";
import { Choice } from "./Choice";
import type { UpdateSettings } from "./LookupSection";
import { optionsStrings } from "./strings";

export function AppearanceSection({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  const t = useT(optionsStrings);
  const pickLang = (v: Lang) => update({ language: v });
  const pickTheme = (v: ThemeSetting) => update({ theme: v });
  return (
    <section class="card stack" aria-labelledby="sec-appearance">
      <h2 id="sec-appearance">{t("appearance.title")}</h2>
      <div class="stack" role="radiogroup" aria-labelledby="lbl-language">
        <h3 id="lbl-language">{t("appearance.language")}</h3>
        <div class="row choices">
          <Choice name="language" value="vi" current={settings.language} onPick={pickLang} title={t("appearance.langVi")} />
          <Choice name="language" value="en" current={settings.language} onPick={pickLang} title={t("appearance.langEn")} />
        </div>
      </div>
      <div class="stack" role="radiogroup" aria-labelledby="lbl-theme">
        <h3 id="lbl-theme">{t("appearance.theme")}</h3>
        <div class="row choices">
          <Choice name="theme" value="system" current={settings.theme} onPick={pickTheme} title={t("appearance.themeSystem")} />
          <Choice name="theme" value="light" current={settings.theme} onPick={pickTheme} title={t("appearance.themeLight")} />
          <Choice name="theme" value="dark" current={settings.theme} onPick={pickTheme} title={t("appearance.themeDark")} />
        </div>
      </div>
    </section>
  );
}
