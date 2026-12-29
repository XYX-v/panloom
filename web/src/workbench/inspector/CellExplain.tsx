import { useEffect, useRef } from "react";
import { create } from "zustand";
import type { Lang } from "../../content/copy";
import { useSession } from "../../session/store";
import { Icon } from "../ui";

/** The matrix cell the user last activated, published by the bottom pane. */
export interface CellRecord {
  region: string;
  hap: string;
  index: number;
  /** Position and gene text for the column. */
  column: string;
  observed: string;
  /** null while the matrix shows observed values only for this cell. */
  predicted: string | null;
  method: string;
  view: "observed" | "imputed";
  mask: string;
  filled: boolean;
  decision?: string;
}

export const useCellStore = create<{ cell: CellRecord | null; setCell: (cell: CellRecord | null) => void }>()((set) => ({
  cell: null,
  setCell: (cell) => set({ cell }),
}));

const DECISION: Record<string, { zh: string; en: string }> = {
  I: { zh: "可补（频次和准确率达标）", en: "imputable (frequency and accuracy pass)" },
  R: { zh: "稀有或低可靠，右上角有一个角标", en: "rare or low-confidence (one corner mark)" },
  A: { zh: "参考面板里没有这个等位，两个角标", en: "allele absent from the panel (two corner marks)" },
  "?": { zh: "不可评估", en: "not evaluable" },
};

/** `clearOn` drops the card when the user moves to a different node or gene. */
export function CellExplain({ lang, clearOn }: { lang: Lang; clearOn: string }) {
  const cell = useCellStore((s) => s.cell);
  const setCell = useCellStore((s) => s.setCell);
  const region = useSession((s) => s.region);
  const seen = useRef(clearOn);

  useEffect(() => {
    if (seen.current === clearOn) return;
    seen.current = clearOn;
    setCell(null);
  }, [clearOn, setCell]);

  if (!cell || cell.region !== region) return null;
  const zh = lang === "zh";
  const known = cell.observed !== ".";
  const guess = cell.predicted;
  const hasGuess = guess != null && guess !== ".";

  const observedText = known ? cell.observed : zh ? "没有观测到（缺失，显示为 ?）" : "not observed (missing, shown as ?)";
  const predictedText = hasGuess
    ? `${guess}（${cell.method}）`
    : guess == null
      ? zh ? "还没做预测（当前只看观测值）" : "none yet (observed values only)"
      : zh ? "推不出来：相近的参考单倍型在这里没有观测值" : "none: no close reference haplotype was observed here";
  const matchText = !known
    ? zh ? "无法核对：没有观测值可比" : "cannot check: nothing observed to compare with"
    : !hasGuess
      ? zh ? "无法核对" : "cannot check"
      : guess === cell.observed
        ? zh ? "一致（预测对了）" : "match (prediction was right)"
        : zh ? "不一致（预测错了）" : "mismatch (prediction was wrong)";

  return (
    <div className="wb-inspect__card cell-explain" data-surface="inspector-cell" aria-live="polite">
      <div className="cell-explain__head">
        <p className="wb-inspect__k">{zh ? "刚点的矩阵格子" : "Matrix cell you picked"}</p>
        <button type="button" className="wb-inspect__x" aria-label={zh ? "关掉格子说明" : "Dismiss cell explanation"} onClick={() => setCell(null)}>
          <Icon name="x" size={12} />
        </button>
      </div>
      <p className="wb-inspect__id">{cell.hap}</p>
      <p className="wb-inspect__hint">{cell.column}</p>
      <dl className="cell-explain__dl">
        <dt>{zh ? "观测值" : "Observed"}</dt>
        <dd data-field="observed">{observedText}</dd>
        <dt>{zh ? "预测值" : "Predicted"}</dt>
        <dd data-field="predicted">{predictedText}</dd>
        <dt>{zh ? "预测对不对" : "Matched?"}</dt>
        <dd data-field="match">{matchText}</dd>
        {cell.decision && DECISION[cell.decision] ? (
          <>
            <dt>{zh ? "决策标签" : "Decision"}</dt>
            <dd>
              {cell.decision} = {DECISION[cell.decision]![lang]}
            </dd>
          </>
        ) : null}
      </dl>
      {cell.view === "imputed" && known && hasGuess ? (
        <p className="wb-inspect__hint">
          {zh
            ? `“含补全”视图会故意遮住约 ${cell.mask}% 的观测格来测试，所以这格可能显示预测值。`
            : `The imputed view hides about ${cell.mask}% of observed cells as a test, so this cell may show the prediction.`}
        </p>
      ) : null}
      <ul className="cell-explain__key">
        <li>{zh ? "0 = 参考等位；1、2…（10 以后写 A、B…）= 第几种替代等位。只是编号，不是分数。" : "0 = reference allele; 1, 2… (A, B… from 10) = which alternate allele. Labels, not scores."}</li>
        <li>{zh ? "? = 这条单倍型在这里没有观测值，不等于 0。" : "? = nothing observed for this haplotype here; it does not mean 0."}</li>
        <li>{zh ? "实心格 = 观测值；斜线格 = 未知或模型预测值；红框 = 预测和观测不一致。" : "Solid = observed; hatched = unknown or predicted; rose outline = prediction differs from observed."}</li>
      </ul>
      {cell.filled ? <p className="wb-inspect__hint">{zh ? "这格已用推测补全。撤销：再点一次这个格子。" : "This cell is filled with a guess. To undo, click the cell again."}</p> : null}
    </div>
  );
}
