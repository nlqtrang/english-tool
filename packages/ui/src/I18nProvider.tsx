import type { Lang } from "@english-tool/core";
import { createContext, type ComponentChildren } from "preact";
import { useCallback, useContext } from "preact/hooks";
import { translate, type Params, type Strings } from "./i18n";

const LangContext = createContext<Lang>("vi");

/** Provides the UI language to every `useLang` / `useT` below it. */
export function I18nProvider({ lang, children }: { lang: Lang; children: ComponentChildren }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export function useLang(): Lang {
  return useContext(LangContext);
}

/** Returns `t(key, params?)` bound to the current language and the given catalog. */
export function useT<K extends string>(strings: Strings<K>): (key: K, params?: Params) => string {
  const lang = useLang();
  return useCallback((key: K, params?: Params) => translate(strings, lang, key, params), [strings, lang]);
}
