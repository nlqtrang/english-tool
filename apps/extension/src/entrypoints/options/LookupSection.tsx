import { useEffect, useState } from "preact/hooks";
import type { DisplayMode, LookupTrigger, Settings } from "@english-tool/core";
import { useT } from "@english-tool/ui";
import { Choice } from "./Choice";
import { optionsStrings } from "./strings";

export type UpdateSettings = (patch: Partial<Settings>) => void;

function useShortcuts(notSet: string): Record<string, string> {
  const [map, setMap] = useState<Record<string, string>>({});
  useEffect(() => {
    void browser.commands.getAll().then((cmds) => {
      setMap(Object.fromEntries(cmds.map((c) => [c.name ?? "", c.shortcut || notSet])));
    });
    // Re-read only when the "not set" label changes (language switch).
  }, [notSet]);
  return map;
}

export function LookupSection({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  const t = useT(optionsStrings);
  const keys = useShortcuts(t("lookup.shortcutNotSet"));
  const pick = (v: LookupTrigger) => update({ lookupTrigger: v });
  return (
    <section class="card stack" aria-labelledby="sec-lookup">
      <h2 id="sec-lookup">{t("lookup.title")}</h2>
      <div class="stack" role="radiogroup" aria-labelledby="sec-lookup">
        <Choice name="trigger" value="auto" current={settings.lookupTrigger} onPick={pick} title={t("lookup.auto")} />
        <Choice
          name="trigger"
          value="shortcut"
          current={settings.lookupTrigger}
          onPick={pick}
          title={t("lookup.shortcut")}
          hint={t("lookup.shortcutHint")}
        />
      </div>
      <p class="small">
        {t("lookup.keysLookup")}
        <kbd>{keys["lookup-selection"] ?? "…"}</kbd>
        {t("lookup.keysSave")}
        <kbd>{keys["save-selection"] ?? "…"}</kbd>
        {t("lookup.keysPopup")}
        <kbd>S</kbd>
        {t("lookup.keyS")}
        <kbd>F</kbd>
        {t("lookup.keyF")}
        <kbd>P</kbd>
        {t("lookup.keyP")}
        <kbd>Esc</kbd>
        {t("lookup.keyEsc")}
        <button type="button" class="btn-link" onClick={() => void browser.tabs.create({ url: "chrome://extensions/shortcuts" })}>
          {t("lookup.changeShortcuts")}
        </button>
      </p>
    </section>
  );
}

export function DisplaySection({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  const t = useT(optionsStrings);
  const pick = (v: DisplayMode) => update({ displayMode: v });
  return (
    <section class="card stack" aria-labelledby="sec-display">
      <h2 id="sec-display">{t("display.title")}</h2>
      <div class="stack" role="radiogroup" aria-labelledby="sec-display">
        <Choice
          name="mode"
          value="full"
          current={settings.displayMode}
          onPick={pick}
          title={t("display.full")}
          hint={t("display.fullHint")}
        />
        <Choice
          name="mode"
          value="compact"
          current={settings.displayMode}
          onPick={pick}
          title={t("display.compact")}
          hint={t("display.compactHint")}
        />
      </div>
      <p class="muted small">
        {t("display.tempPre")}
        <kbd>F</kbd>.
      </p>
    </section>
  );
}
