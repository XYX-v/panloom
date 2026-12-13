import type { Lang } from "../../content/copy";
import { BENCH } from "../../content/copy";
import type { CaseDone, CaseStep } from "../../model/demo";
import { CASE_STEPS } from "../../model/demo";
import { useBenchUi } from "../ui/benchUi";
import { Icon } from "../ui/Icon";
import { CaseSteps } from "../CaseBar";

type TFn = (text: Record<Lang, string>) => string;

const CARDS: { key: "fork" | "compare" | "reconcile"; zh: string; en: string; actionZh: string; actionEn: string }[] = [
  { key: "fork", zh: "看分叉位点", en: "See a fork site", actionZh: "选中分叉", actionEn: "Select fork" },
  { key: "compare", zh: "比较两条单倍型", en: "Compare two haplotypes", actionZh: "打开对照", actionEn: "Open compare" },
  { key: "reconcile", zh: "对账差异", en: "Reconcile differences", actionZh: "打开对账", actionEn: "Open reconcile" },
];

export function TasksSection({
  lang,
  t,
  caseDone,
  stepNow,
  allDone,
  status,
  onStartFork,
  onStartCompare,
  onStartReconcile,
  onResetCase,
}: {
  lang: Lang;
  t: TFn;
  caseDone: CaseDone;
  stepNow: CaseStep;
  allDone: boolean;
  status: string;
  onStartFork: () => void;
  onStartCompare: () => void;
  onStartReconcile: () => void;
  onResetCase: () => void;
}) {
  const setRail = useBenchUi((s) => s.setRail);
  const setInspectorTab = useBenchUi((s) => s.setInspectorTab);
  const doneN = CASE_STEPS.filter((key) => caseDone[key]).length;

  function run(key: (typeof CARDS)[number]["key"]) {
    if (key === "fork") onStartFork();
    else if (key === "compare") {
      onStartCompare();
      setInspectorTab("compare");
      setRail("haps");
    } else {
      onStartReconcile();
      setRail("audit");
    }
  }

  return (
    <div className="wb-side__stack" data-block="tasks">
      <div data-surface="task-bar">
        <p className="wb-side__kicker">{lang === "zh" ? "开始" : "Getting started"}</p>
        <CaseSteps lang={lang} caseDone={caseDone} stepNow={stepNow} allDone={allDone} />
        <p className="wb-side__status" data-surface="task-now">
          {status}
        </p>
      </div>

      <div className="wb-side__rule" />

      <div className="wb-progress" role="progressbar" aria-valuemin={0} aria-valuemax={6} aria-valuenow={doneN} aria-label={lang === "zh" ? `进度 ${doneN} / 6` : `Progress ${doneN} / 6`}>
        <span className="wb-progress__bar" style={{ width: `${(doneN / 6) * 100}%` }} />
      </div>
      <p className="wb-side__meta">
        {doneN} / 6{allDone ? ` · ${t(BENCH.done)}` : ""}
      </p>

      <ul className="wb-task-cards">
        {CARDS.map((card) => {
          const done = caseDone[card.key];
          return (
            <li key={card.key}>
              <button type="button" className={done ? "wb-task-card is-done" : "wb-task-card"} onClick={() => run(card.key)}>
                <span className={done ? "wb-task-card__tick is-on" : "wb-task-card__tick"} aria-hidden="true">
                  {done ? <Icon name="check" size={14} /> : null}
                </span>
                <span className="wb-task-card__body">
                  <span className="wb-task-card__title">{lang === "zh" ? card.zh : card.en}</span>
                  <span className="wb-task-card__go">{lang === "zh" ? card.actionZh : card.actionEn}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <button type="button" className="wb-side__btn" onClick={onResetCase}>
        <Icon name="undo" size={14} />
        {lang === "zh" ? "重置进度" : "Reset progress"}
      </button>
    </div>
  );
}
