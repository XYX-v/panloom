import { bindDrag } from "./drag";

export function Splitter({
  axis,
  label,
  hidden = false,
  onDelta,
  onStep,
  onReset,
}: {
  axis: "x" | "y";
  label: string;
  hidden?: boolean;
  onDelta: (dx: number, dy: number) => void;
  onStep: (direction: number) => void;
  onReset: () => void;
}) {
  return (
    <div
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : 0}
      data-axis={axis}
      data-hidden={hidden ? "yes" : "no"}
      className="split"
      onPointerDown={hidden ? undefined : bindDrag(onDelta)}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        if (hidden) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowUp") onStep(-1);
        if (event.key === "ArrowRight" || event.key === "ArrowDown") onStep(1);
      }}
    />
  );
}
