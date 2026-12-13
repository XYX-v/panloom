import { useEffect, useState } from "react";
import type { Lang } from "../../content/copy";
import { RECONCILE_CATS, RECONCILE_COLOR } from "../constants";
import { count } from "../../data/format";
import { Icon } from "../ui/Icon";

const BLURB: Record<string, { zh: string; en: string }> = {
  match: { zh: "图与线性一致", en: "Same in graph and linear" },
  graph_only: { zh: "只在图上见到", en: "Present only in the graph" },
  linear_only: { zh: "只在线性见到", en: "Present only in linear" },
  allele_mismatch: { zh: "等位不一致", en: "Alleles disagree here" },
  incomparable: { zh: "无法对齐比较", en: "Cannot compare this site" },
};

export function AuditSection({
  lang,
  reconcileCat,
  pickReconcile,
  reconcileTotals,
  reconcileSites,
  jumpToPos,
}: {
  lang: Lang;
  reconcileCat: string | null;
  pickReconcile: (cat: string) => void;
  reconcileTotals?: Record<string, number>;
  reconcileSites: { pos?: number; ref?: string; alt?: string; category?: string }[];
  jumpToPos: (pos: number) => void;
}) {
  const listed = reconcileSites.filter((rec) => rec.pos != null).slice(0, 10);
  const [cursor, setCursor] = useState(0);
  useEffect(() => {
    setCursor(0);
  }, [reconcileCat]);
  const first = listed[0]?.pos;
  const nextPos = listed.length ? listed[(cursor + 1) % listed.length]?.pos : undefined;

  return (
    <div className="wb-side__stack" data-block="region">
      <div className="reconcile-cats wb-audit-cats" data-surface="reconcile-cats">
        {RECONCILE_CATS.map((item) => {
          const n = reconcileTotals?.[item.key];
          const on = reconcileCat === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={on ? "wb-audit-card is-on" : "wb-audit-card"}
              data-surface="reconcile-cat"
              data-cat={item.key}
              onClick={() => pickReconcile(item.key)}
            >
              <span className="wb-dot" style={{ background: RECONCILE_COLOR[item.key] ?? "#5c6573" }} aria-hidden="true" />
              <span className="wb-audit-card__n mono">{n != null ? count(n) : "—"}</span>
              <span className="wb-audit-card__label">{lang === "zh" ? item.zh : item.en}</span>
              <span className="wb-audit-card__blurb">{lang === "zh" ? BLURB[item.key]?.zh : BLURB[item.key]?.en}</span>
            </button>
          );
        })}
      </div>

      {reconcileCat ? (
        <div className="wb-side__row">
          <button
            type="button"
            className="wb-side__btn"
            disabled={first == null}
            onClick={() => first != null && jumpToPos(first)}
          >
            <Icon name="target" size={14} />
            {lang === "zh" ? "跳到第一处" : "Jump to first"}
          </button>
          <button
            type="button"
            className="wb-side__btn"
            disabled={nextPos == null}
            onClick={() => {
              if (nextPos == null || !listed.length) return;
              const nextIdx = (cursor + 1) % listed.length;
              setCursor(nextIdx);
              jumpToPos(nextPos);
            }}
          >
            {lang === "zh" ? "下一处" : "Next"}
          </button>
        </div>
      ) : (
        <p className="wb-side__hint">{lang === "zh" ? "点一类看位点。" : "Click a category to list sites."}</p>
      )}

      {listed.length ? (
        <ul className="wb-site-list">
          {listed.map((rec, index) => (
            <li key={`${rec.pos}-${index}`}>
              <button
                type="button"
                className="wb-site-row"
                data-surface="reconcile-site"
                data-pos={String(rec.pos ?? "")}
                onClick={() => rec.pos != null && jumpToPos(rec.pos)}
              >
                <span className="mono">{count(rec.pos)}</span>
                <span className="mono">
                  {rec.ref ?? "·"}/{rec.alt ?? "·"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
