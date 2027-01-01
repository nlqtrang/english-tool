import { localeOf } from "@english-tool/ui";
import type { Lang } from "@english-tool/core";

/** Plural category suffix for catalog keys such as `due.label.one` / `due.label.other`. */
export function plural(lang: Lang, n: number): "one" | "other" {
  return new Intl.PluralRules(localeOf(lang)).select(n) === "one" ? "one" : "other";
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A short duration such as "10 min" / "10 phút" or "3 days" / "3 ngày", rounded to one unit. */
export function formatInterval(ms: number, lang: Lang): string {
  const locale = localeOf(lang);
  const fmt = (value: number, unit: "minute" | "hour" | "day" | "month" | "year", digits = 0) =>
    new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: digits }).format(value);
  if (ms < HOUR) return fmt(Math.max(1, Math.round(ms / MINUTE)), "minute");
  if (ms < DAY) return fmt(Math.round(ms / HOUR), "hour");
  const days = Math.round(ms / DAY);
  if (days < 30) return fmt(days, "day");
  if (days < 365) return fmt(Math.round(days / 30), "month");
  return fmt(days / 365, "year", 1);
}
