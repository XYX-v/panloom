import type { Lang } from "../content/copy";
import { BENCH, CASE } from "../content/copy";
import type { CaseDone, CaseStep } from "../model/demo";

type TFn = (text: Record<Lang, string>) => string;

export function CaseBar({
  lang,
  t,
  caseDone,
  stepNow,
  allDone,
  status,
  onHide,
}: {
  lang: Lang;
  t: TFn;
  caseDone: CaseDone;
  stepNow: CaseStep;
  allDone: boolean;
  status: string;
  onHide: () => void;
}) {
  return (
    <nav className="bench__tasks" data-surface="task-bar" aria-label={lang === "zh" ? "C4 案例" : "C4 case"}>
      <ol>
        {(Object.keys(CASE) as CaseStep[]).map((key, index) => {
          const item = CASE[key];
          const done = caseDone[key];
          const current = !allDone && key === stepNow;
          return (
            <li key={key} data-step={key} className={done ? "is-done" : current ? "is-current" : undefined}>
              <span className="bench__task-n">{done ? "✓" : index + 1}</span>
              {lang === "zh" ? item.zh : item.en}
            </li>
          );
        })}
      </ol>
      <p className="bench__now" data-surface="task-now">
        {status}
      </p>
      <button type="button" className="btn btn--quiet" data-surface="case-toggle" onClick={onHide}>
        {t(BENCH.caseHide)}
      </button>
    </nav>
  );
}
