import type { ReactNode } from "react";
import type { PanelId } from "../app/prefs";
import type { Lang } from "../content/copy";
import { Icon, type IconName } from "./ui/Icon";

export interface TaskAction {
  key: string;
  label: string;
  title: string;
  icon?: IconName;
  primary?: boolean;
  pressed?: boolean;
  onClick: () => void;
  /** Stable hooks used by the guide and tests. */
  mark?: string;
  surface?: string;
}

const COPY: Record<PanelId, { icon: IconName; zh: [string, string]; en: [string, string] }> = {
  look: {
    icon: "layers",
    zh: ["看图", "搜一个基因，或挑两条单倍型对照，图上会标出来。"],
    en: ["Look", "Find a gene, or compare two haplotypes, and the graph marks them."],
  },
  impute: {
    icon: "grid",
    zh: ["补全", "只测一部分位点，用 464 条参考单倍型推测其余位点。"],
    en: ["Impute", "Type some sites, infer the rest from 464 reference haplotypes."],
  },
  audit: {
    icon: "shield",
    zh: ["审计", "检查图和线性参考在哪些位点说法不一样。"],
    en: ["Audit", "Find sites where the graph and the linear reference disagree."],
  },
  results: {
    icon: "model",
    zh: ["结果", "哪些位点可以不测，哪些必须直接测。"],
    en: ["Results", "Which sites can be skipped, and which must be typed."],
  },
};

export function TaskBar({
  lang,
  panel,
  actions,
  note,
  chips,
}: {
  lang: Lang;
  panel: PanelId;
  actions: TaskAction[];
  /** Live numbers for the results page. */
  note?: string | null;
  /** What is currently drawn on the graph. */
  chips?: ReactNode;
}) {
  const copy = COPY[panel];
  const [title, hint] = lang === "zh" ? copy.zh : copy.en;
  return (
    <div className="wb-task" data-surface="task-bar" data-panel={panel}>
      <div className="wb-task__text" key={panel}>
        <span className="wb-task__title">
          <Icon name={copy.icon} size={14} />
          {title}
        </span>
        <span className="wb-task__hint">{hint}</span>
      </div>
      {chips}
      <div className="wb-task__actions" data-guide="quick" key={`a-${panel}`}>
        {actions.map((action) => (
          <button
            key={action.key}
            type="button"
            className={action.primary ? "wb-task__btn is-primary" : action.pressed ? "wb-task__btn is-on" : "wb-task__btn"}
            title={action.title}
            aria-pressed={action.pressed}
            data-guide-btn={action.mark}
            data-surface={action.surface}
            onClick={action.onClick}
          >
            {action.icon ? <Icon name={action.icon} size={14} /> : null}
            {action.label}
          </button>
        ))}
      </div>
      {note ? (
        <p className="wb-evidence" data-surface="evidence">
          {note}
        </p>
      ) : null}
    </div>
  );
}
