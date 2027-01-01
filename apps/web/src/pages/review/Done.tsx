import { useEffect, useRef } from "preact/hooks";
import type { Rating } from "@english-tool/core";
import { IconCheck, localeOf, sharedStrings, useLang, useT } from "@english-tool/ui";
import { plural } from "./format";
import { RATINGS } from "./RatingBar";
import { reviewStrings } from "./strings";
import { useRevealKey } from "./useRevealKey";

/** Session-end screen: how many reviews, split by rating. Enter / Space goes back. */
export function Done({ counts, onBack }: { counts: Record<Rating, number>; onBack: () => void }) {
  const lang = useLang();
  const t = useT(reviewStrings);
  const ts = useT(sharedStrings);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  useRevealKey(onBack, true);

  const total = RATINGS.reduce((sum, r) => sum + counts[r.rating], 0);
  const number = new Intl.NumberFormat(localeOf(lang));
  return (
    <section class="surface surface-raised rv-done state" aria-labelledby="rv-done-title">
      <div class="state-icon" aria-hidden="true">
        <IconCheck size={28} />
      </div>
      <h1 id="rv-done-title" class="state-title">
        {t("done.title")}
      </h1>
      <p class="state-text" role="status">
        {total > 0 ? t(`done.text.${plural(lang, total)}`, { n: total }) : t("done.empty")}
      </p>
      {total > 0 ? (
        <ul class="rv-counts">
          {RATINGS.map(({ rating }) => (
            <li key={rating} class={`rv-count rv-count-${rating}`}>
              <strong>{number.format(counts[rating])}</strong>
              <span>{ts(`rating.${rating}`)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div class="state-actions">
        <button ref={button} type="button" class="btn-primary btn-lg" aria-keyshortcuts="Enter" onClick={onBack}>
          {t("done.back")}
          <kbd class="kbd-hint" aria-hidden="true">
            Enter
          </kbd>
        </button>
      </div>
    </section>
  );
}
