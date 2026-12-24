import { Pills } from "../../app/Explorer";
import { MASKS, METHODS } from "../../app/prefs";
import type { MaskPct, MethodKey, PanelId } from "../../app/prefs";
import type { MatrixView } from "../../charts/AlleleGrid";
import { MaskCurve } from "../../charts/MaskCurve";
import type { Lang } from "../../content/copy";
import { BENCH } from "../../content/copy";
import { acc, count } from "../../data/format";
import { FIGURES } from "../constants";
import type { Axis, BottomKind, FigKey } from "../types";
import { isDecisionRegion } from "../types";
import type { RegionId } from "../../app/prefs";
import { Badge } from "../ui/Badge";

type TFn = (text: Record<Lang, string>) => string;

const METHOD_BLURB: Record<MethodKey, { zh: string; en: string }> = {
  majority: { zh: "列上众数等位。", en: "Column-wise majority allele." },
  nn: { zh: "拷贝最近邻单倍型。", en: "Copy the nearest haplotype." },
  attention_v2: { zh: "图上已部署；稀有位点仍输给最近邻。", en: "Deployed on figure; rare sites still lose to NN." },
};

export function ModelsSection({
  lang,
  t,
  panel,
  method,
  setMethod,
  setPanel,
  setBottom,
  mask,
  setMask,
  rareLoses,
  rareV2,
  rareNn,
  rareN,
  viewMode,
  setViewMode,
  masks,
  maskKey,
  axis,
  setAxis,
  fig,
  setFig,
  figDeployed,
  region,
}: {
  lang: Lang;
  t: TFn;
  panel: PanelId;
  method: MethodKey;
  setMethod: (method: MethodKey) => void;
  setPanel: (panel: PanelId) => void;
  setBottom: (bottom: BottomKind) => void;
  mask: MaskPct;
  setMask: (mask: MaskPct) => void;
  rareLoses: boolean;
  rareV2?: number;
  rareNn?: number;
  rareN?: number;
  viewMode: MatrixView;
  setViewMode: (view: MatrixView) => void;
  masks?: Record<string, Record<string, number>>;
  maskKey: string;
  axis: Axis;
  setAxis: (axis: Axis) => void;
  fig: FigKey;
  setFig: (fig: FigKey) => void;
  figDeployed: Partial<Record<FigKey, boolean>>;
  region: RegionId;
}) {
  return (
    <div className="wb-side__stack">
      <div className={panel === "impute" ? "wb-side__block is-focus" : "wb-side__block"} data-block="impute">
        {region === "ecoli" ? (
          <p className="wb-side__hint">
            {lang === "zh"
              ? "本图没有部署 M2 补全。合池 / 稀有位点数字属于人类 C4 矩阵，不写在大肠杆菌上。"
              : "This graph has no deployed M2. Pooled and rare-site scores belong to the human C4 matrix, not E. coli."}
          </p>
        ) : (
          <>
            <div className="wb-method-list" role="radiogroup" aria-label={lang === "zh" ? "M2 方法" : "M2 method"}>
              {METHODS.map((item) => {
                const on = method === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="radio"
                    className={on ? "wb-method is-on" : "wb-method"}
                    aria-checked={on}
                    onClick={() => {
                      setMethod(item.key);
                      setPanel("impute");
                      setBottom("matrix");
                    }}
                  >
                    <span className="wb-method__name">{lang === "zh" ? item.zh : item.en}</span>
                    <span className="wb-method__blurb">{lang === "zh" ? METHOD_BLURB[item.key].zh : METHOD_BLURB[item.key].en}</span>
                  </button>
                );
              })}
            </div>
            {rareLoses ? (
              <p className="wb-side__warn">
                {lang === "zh"
                  ? `稀有位点注意力 v2 ${acc(rareV2)} 输给最近邻 ${acc(rareNn)}（n=${count(rareN)}）。`
                  : `Rare sites: attention v2 ${acc(rareV2)} loses to NN ${acc(rareNn)} (n=${count(rareN)}).`}
              </p>
            ) : null}
            <Pills
              legend={lang === "zh" ? "遮蔽" : "Mask"}
              value={mask}
              onChange={(next: MaskPct) => {
                setMask(next);
                setPanel("impute");
              }}
              options={MASKS.map((item) => ({ key: item.pct, label: `${item.pct}%` }))}
            />
            <Pills
              legend={lang === "zh" ? "矩阵" : "Matrix"}
              value={viewMode}
              onChange={(next: MatrixView) => {
                setViewMode(next);
                setPanel("impute");
                setBottom("matrix");
              }}
              options={[
                { key: "observed", label: t(BENCH.observedOnly) },
                { key: "imputed", label: t(BENCH.withImpute) },
              ]}
            />
            {masks ? (
              <div className="wb-curve">
                <MaskCurve masks={masks} method={method} maskKey={maskKey} />
              </div>
            ) : null}
          </>
        )}
      </div>

      {region === "ecoli" ? null : (
      <div className={panel === "audit" ? "wb-side__block is-focus" : "wb-side__block"} data-block="audit">
        <Pills
          legend={lang === "zh" ? "M1 审计轴" : "M1 audit axis"}
          value={axis}
          onChange={(next: Axis) => {
            setAxis(next);
            setPanel("audit");
            setBottom("scores");
          }}
          options={[
            { key: "freq", label: lang === "zh" ? "队列频率" : "Cohort frequency" },
            { key: "type", label: "indel / SNV" },
          ]}
        />
      </div>
      )}

      <div className={panel === "results" ? "wb-side__block is-focus" : "wb-side__block"} data-block="results">
        <p className="wb-side__kicker">{lang === "zh" ? "结果图" : "Result figure"}</p>
        <ul className="wb-fig-list">
          {FIGURES.filter((item) => {
            if (item.key === "decision") return isDecisionRegion(region);
            if (region === "ecoli") return item.key === "coverage" || item.key === "gene" || item.key === "mash" || item.key === "undeployed";
            return true;
          }).map((item) => {
            const on = item.key === fig;
            const deployed = figDeployed[item.key];
            return (
              <li key={item.key}>
                <button
                  type="button"
                  className={on ? "wb-fig is-on" : "wb-fig"}
                  onClick={() => {
                    setFig(item.key);
                    setPanel("results");
                    setBottom("scores");
                  }}
                >
                  <span>{lang === "zh" ? item.zh : item.en}</span>
                  <Badge variant="status" status={deployed ? "ok" : "mute"}>
                    {deployed ? (lang === "zh" ? "已部署" : "deployed") : lang === "zh" ? "未部署" : "not deployed"}
                  </Badge>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
