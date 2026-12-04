import { acc } from "../data/format";

export type MethodKey = "majority" | "nn" | "attention_v2";

const ORDER: MethodKey[] = ["majority", "nn", "attention_v2"];
const LABEL: Record<MethodKey, string> = {
  majority: "majority",
  nn: "NN",
  attention_v2: "attention v2",
};

interface Props {
  masks: Record<string, Record<string, number>>;
  method: MethodKey;
  maskKey: string;
}

const KEYS = ["random:0.05", "random:0.20", "random:0.50"] as const;
const XS = [5, 20, 50];

export function MaskCurve({ masks, method, maskKey }: Props) {
  const W = 640;
  const H = 220;
  const L = 44;
  const R = 16;
  const T = 16;
  const B = 36;
  const innerW = W - L - R;
  const innerH = H - T - B;
  const xOf = (pct: number) => L + ((pct - 5) / 45) * innerW;
  const yOf = (v: number) => T + (1 - (v - 0.88) / 0.12) * innerH;

  return (
    <svg className="curve" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="mask rate versus pooled accuracy">
      <line x1={L} x2={L} y1={T} y2={H - B} stroke="var(--rule)" />
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="var(--rule)" />
      {[0.90, 0.94, 0.98].map((tick) => (
        <g key={tick}>
          <line x1={L} x2={W - R} y1={yOf(tick)} y2={yOf(tick)} stroke="var(--rule)" strokeDasharray="2 4" />
          <text x={L - 8} y={yOf(tick) + 4} textAnchor="end" className="curve__tick">
            {tick.toFixed(2)}
          </text>
        </g>
      ))}
      {XS.map((pct) => (
        <text key={pct} x={xOf(pct)} y={H - 12} textAnchor="middle" className="curve__tick">
          {pct}%
        </text>
      ))}
      {ORDER.map((key) => {
        const pts = KEYS.map((k, i) => {
          const y = masks[k]?.[key];
          if (y == null) return null;
          return `${xOf(XS[i] ?? 5).toFixed(1)},${yOf(y).toFixed(1)}`;
        }).filter((p): p is string => p !== null);
        return (
          <polyline
            key={key}
            fill="none"
            stroke={key === method ? "var(--navy)" : "var(--rule-strong)"}
            strokeWidth={key === method ? 2.4 : 1.2}
            points={pts.join(" ")}
          />
        );
      })}
      {KEYS.map((k, i) => {
        const y = masks[k]?.[method];
        if (y == null) return null;
        const on = k === maskKey;
        return (
          <g key={k}>
            <circle cx={xOf(XS[i] ?? 5)} cy={yOf(y)} r={on ? 5 : 3.2} fill={on ? "var(--gold)" : "var(--navy)"} />
            {on ? (
              <text x={xOf(XS[i] ?? 5) + 8} y={yOf(y) - 8} className="curve__tick">
                {LABEL[method]} {acc(y)}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
