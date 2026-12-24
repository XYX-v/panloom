import type { Lang } from "../content/copy";
import { Icon } from "./ui/Icon";

export function WelcomeCard({
  lang,
  facts,
  tryLabel = "C4A",
  onTryC4A,
  onTour,
  onHelp,
  onDismiss,
}: {
  lang: Lang;
  facts?: readonly string[];
  tryLabel?: string;
  onTryC4A: () => void;
  onTour: () => void;
  onHelp: () => void;
  onDismiss: () => void;
}) {
  const title = lang === "zh" ? "从这里开始" : "Start here";
  const lead =
    lang === "zh"
      ? "图、矩阵、详情联动。数字只来自已加载 JSON。"
      : "Graph, matrix, and detail stay linked. Numbers come from loaded JSON.";

  return (
    <div className="welcome" data-surface="welcome">
      <div className="welcome__card">
        <button
          type="button"
          className="wb-icon-btn welcome__x"
          aria-label={lang === "zh" ? "关闭" : "Dismiss"}
          onClick={onDismiss}
        >
          <Icon name="x" size={12} />
        </button>
        <h2>{title}</h2>
        {facts?.length ? (
          <ul className="welcome__facts">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        ) : (
          <p>{lead}</p>
        )}
        <div className="welcome__actions">
          <button type="button" className="btn" onClick={onTryC4A}>
            {lang === "zh" ? `试试 ${tryLabel}` : `Try ${tryLabel}`}
          </button>
          <button type="button" className="btn btn--quiet" onClick={onTour}>
            {lang === "zh" ? "看 5 分钟路线" : "5-minute tour"}
          </button>
          <button type="button" className="btn btn--quiet" onClick={onHelp}>
            {lang === "zh" ? "读快捷键" : "Read shortcuts"}
          </button>
        </div>
      </div>
    </div>
  );
}
