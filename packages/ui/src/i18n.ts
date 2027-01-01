import type { Lang } from "@english-tool/core";

/** One catalog per UI language, with identical key sets. */
export interface Strings<K extends string> {
  vi: Record<K, string>;
  en: Record<K, string>;
}

/**
 * Declares a string catalog. Keys are taken from `vi`; `en` must have exactly the same keys
 * (a missing key or an extra key in an inline object literal is a type error).
 */
export function defineStrings<K extends string>(s: { vi: Record<K, string>; en: NoInfer<Record<K, string>> }): Strings<K> {
  return s;
}

export type Params = Record<string, string | number>;

/**
 * Looks up `key` in the catalog for `lang` and fills `{name}` placeholders from `params`.
 * Number params are formatted for `lang` (`1,000` / `1.000`). An unknown `lang` falls back to `vi`.
 */
export function translate<K extends string>(strings: Strings<K>, lang: Lang, key: K, params?: Params): string {
  // Defence in depth: settings are validated when read, but never crash a render on a bad language.
  const table: Record<K, string> | undefined = strings[lang];
  const text = (table ?? strings.vi)[key];
  if (!params) return text;
  const numbers = new Intl.NumberFormat(localeOf(lang));
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    if (value === undefined) return whole;
    return typeof value === "number" ? numbers.format(value) : value;
  });
}

/** BCP 47 tag for `Intl` APIs and the document `lang` attribute. */
export function localeOf(lang: Lang): string {
  return lang === "vi" ? "vi-VN" : "en-US";
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** "2 minutes ago" / "2 phút trước"; under a minute reads as "now". */
export function relativeTime(at: number, now: number, lang: Lang): string {
  const diff = at - now;
  const fmt = new Intl.RelativeTimeFormat(localeOf(lang), { numeric: "auto" });
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms) return fmt.format(Math.round(diff / ms), unit);
  }
  return fmt.format(0, "second");
}
