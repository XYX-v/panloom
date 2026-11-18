import type { Level } from "../model/logic";
import type { MessageKey } from "../model/messages";
import type { Bubble, Crumb } from "../model/zoom";
import type { ViewGraph } from "./regionGraph";

export function CrumbNav({
  symbol,
  crumbs,
  bubbles,
  label,
  levelLabel,
  bubbleLabel,
  tipLabel,
  onCrumb,
}: {
  symbol: string;
  crumbs: readonly Crumb[];
  bubbles: readonly Bubble[];
  label: string;
  levelLabel: (level: Level) => string;
  bubbleLabel: (count: string) => string;
  tipLabel: (count: string) => string;
  onCrumb: (crumb: Crumb) => void;
}) {
  const byId = new Map(bubbles.map((bubble) => [bubble.id, bubble]));
  return (
    <nav className="crumbs" aria-label={label} data-surface="crumbs">
      {crumbs.map((crumb, index) => {
        const text =
          crumb.kind === "region"
            ? symbol
            : crumb.kind === "level" && crumb.level
              ? levelLabel(crumb.level)
              : crumbText(byId.get(crumb.bubbleId ?? ""), bubbleLabel, tipLabel);
        return (
          <span key={crumb.id}>
            {index > 0 ? <span className="crumbs-sep" aria-hidden="true">/</span> : null}
            <button type="button" data-crumb={crumb.id} onClick={() => onCrumb(crumb)}>
              {text}
            </button>
          </span>
        );
      })}
    </nav>
  );
}

export function MiniMap({
  graph,
  view,
  label,
  caption,
  hint,
  wholeLabel,
  onWindow,
}: {
  graph: ViewGraph;
  view: { start: number; end: number };
  label: string;
  caption: string;
  hint: string;
  wholeLabel: string;
  onWindow: (range: { start: number; end: number }) => void;
}) {
  const origin = graph.start;
  const span = Math.max(graph.end - origin + 1, 1);
  const width = Math.max(view.end - view.start + 1, 1);
  return (
    <div className="mini-map">
      <button
        type="button"
        className="mini-map-track"
        data-surface="minimap"
        aria-label={label}
        title={hint}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const ratio = (event.clientX - box.left) / Math.max(box.width, 1);
          const center = origin + ratio * span;
          const used = width >= span - 1 ? Math.max(Math.round(span * 0.3), 1) : width;
          const half = used / 2;
          const start = Math.max(origin, Math.round(center - half));
          const end = Math.min(graph.end, start + used - 1);
          onWindow({ start: Math.max(origin, end - used + 1), end });
        }}
      >
        <i
          style={{
            left: `${((view.start - origin) / span) * 100}%`,
            width: `${(width / span) * 100}%`,
          }}
        />
      </button>
      <span>{caption}</span>
      <button type="button" className="btn-quiet" data-surface="window-whole" onClick={() => onWindow({ start: graph.start, end: graph.end })}>
        {wholeLabel}
      </button>
    </div>
  );
}

function crumbText(
  bubble: Bubble | undefined,
  bubbleLabel: (count: string) => string,
  tipLabel: (count: string) => string,
) {
  if (!bubble) return "";
  const count = String(bubble.members.length);
  return bubble.kind === "tip" ? tipLabel(count) : bubbleLabel(count);
}

export function levelMessage(level: Level): MessageKey {
  return `level.${level}`;
}
