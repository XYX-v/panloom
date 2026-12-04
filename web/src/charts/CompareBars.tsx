import { acc } from "../data/format";

export interface BarItem {
  key: string;
  label: string;
  value: number | null | undefined;
  deployed?: boolean;
  alert?: boolean;
}

interface Props {
  items: BarItem[];
  selected?: string | null;
  onSelect?: (key: string) => void;
  ariaLabel: string;
}

export function CompareBars({ items, selected, onSelect, ariaLabel }: Props) {
  const W = 720;
  const H = 420;
  const L = 170;
  const R = 72;
  const T = 28;
  const B = 36;
  const innerH = H - T - B;
  const values = items.map((item) => item.value).filter((value): value is number => value != null);
  const max = Math.max(1, ...values, 1);
  const row = innerH / Math.max(items.length, 1);

  return (
    <svg className="bars" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
      {items.map((item, index) => {
        const y = T + index * row;
        const v = item.value ?? 0;
        const w = ((item.value ?? 0) / max) * (W - L - R);
        const on = selected === item.key;
        const fill = item.alert ? "var(--madder)" : item.deployed === false ? "var(--madder)" : "var(--navy)";
        return (
          <g
            key={item.key}
            className="plate__hit"
            onClick={() => onSelect?.(item.key)}
            style={{ cursor: onSelect ? "pointer" : "default" }}
          >
            <text x={L - 12} y={y + row * 0.55} textAnchor="end" className="bars__label">
              {item.label}
            </text>
            <rect
              x={L}
              y={y + 10}
              width={Math.max(w, 2)}
              height={Math.max(18, row - 22)}
              fill={fill}
              opacity={on || !selected ? 1 : 0.45}
            />
            {on ? (
              <circle cx={L + Math.max(w, 2) + 10} cy={y + row * 0.5} r={5} fill="var(--gold)" />
            ) : null}
            <text x={L + Math.max(w, 2) + 22} y={y + row * 0.55} className="bars__value">
              {acc(v)}
              {item.deployed === false ? " · not deployed" : item.deployed ? " · deployed" : ""}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
