import { useMemo } from "preact/hooks";
import { rate, type Rating, type ScheduleState } from "@english-tool/core";
import { sharedStrings, useLang, useT } from "@english-tool/ui";
import { formatInterval } from "./format";
import { reviewStrings } from "./strings";

export const RATINGS: { rating: Rating; key: string }[] = [
  { rating: "again", key: "1" },
  { rating: "hard", key: "2" },
  { rating: "good", key: "3" },
  { rating: "easy", key: "4" },
];

/** The four rating buttons, each with its next interval and shortcut key. */
export function RatingBar({
  schedule,
  now,
  busy,
  onRate,
}: {
  schedule: ScheduleState;
  now: number;
  busy: boolean;
  onRate: (rating: Rating) => void;
}) {
  const lang = useLang();
  const t = useT(reviewStrings);
  const ts = useT(sharedStrings);
  const intervals = useMemo(
    () => RATINGS.map(({ rating }) => formatInterval(rate(schedule, rating, now).due - now, lang)),
    [schedule, now, lang],
  );
  return (
    <div class="rv-rate" role="group" aria-label={t("rate.group")} aria-busy={busy}>
      {RATINGS.map(({ rating, key }, i) => {
        const label = ts(`rating.${rating}`);
        const interval = intervals[i] ?? "";
        return (
          <button
            key={rating}
            type="button"
            class={`rv-rate-btn rv-rate-${rating}`}
            aria-label={t("rate.aria", { label, interval })}
            aria-keyshortcuts={key}
            onClick={() => onRate(rating)}
          >
            <span class="rv-rate-label">{label}</span>
            <span class="rv-rate-interval" aria-hidden="true">
              {interval}
            </span>
            <kbd class="kbd-hint" aria-hidden="true">
              {key}
            </kbd>
          </button>
        );
      })}
    </div>
  );
}
