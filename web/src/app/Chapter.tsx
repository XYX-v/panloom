import type { ReactNode } from "react";
import type { ChapterCopy } from "../content/chapters";
import { useI18n } from "./i18n";

interface Props {
  chapter: ChapterCopy;
  children?: ReactNode;
}

export function Chapter({ chapter, children }: Props) {
  const { t } = useI18n();
  const className = [
    "section",
    chapter.dark ? "section--dark" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={className} id={`ch-${chapter.numeral}`} aria-labelledby={`ch-${chapter.numeral}-title`}>
      <div className="wrap">
        <div className="section__head" aria-hidden="true" />
        <div className="section__grid">
          <div className="rail">
            <span className="rail__numeral" aria-hidden="true">
              {chapter.numeral}
            </span>
          </div>
          <div className="section__body">
            <p className="section__kicker mono">{t(chapter.kicker)}</p>
            <h2 className="section__title" id={`ch-${chapter.numeral}-title`}>
              {t(chapter.title)}
            </h2>
            <p className="section__lead">{t(chapter.lead)}</p>
          </div>
          <div className={`section__figure${chapter.wide ? " section__figure--wide" : ""}`}>
            {children ?? <span>{t(chapter.slot)}</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
