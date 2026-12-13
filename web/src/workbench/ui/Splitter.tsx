import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { clampPanelSize } from "./usePanelSize";

export type SplitterAxis = "x" | "y";

export function Splitter({
  axis,
  value,
  onChange,
  min,
  max,
  reverse = false,
  resetValue,
  name,
}: {
  axis: SplitterAxis;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  reverse?: boolean;
  resetValue?: number;
  name?: string;
}) {
  const drag = useRef<{ origin: number; start: number } | null>(null);
  const mounted = useRef(value);

  const applyDelta = (delta: number) => {
    const signed = reverse ? -delta : delta;
    onChange(clampPanelSize(value + signed, min, max));
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      origin: axis === "x" ? event.clientX : event.clientY,
      start: value,
    };
    event.currentTarget.dataset.dragging = "true";
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    const point = axis === "x" ? event.clientX : event.clientY;
    const delta = point - drag.current.origin;
    const signed = reverse ? -delta : delta;
    onChange(clampPanelSize(drag.current.start + signed, min, max));
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 32 : 8;
    let delta = 0;
    if (axis === "x") {
      if (event.key === "ArrowRight") delta = step;
      else if (event.key === "ArrowLeft") delta = -step;
    } else {
      if (event.key === "ArrowDown") delta = step;
      else if (event.key === "ArrowUp") delta = -step;
    }
    if (!delta) return;
    event.preventDefault();
    applyDelta(delta);
  };

  const onDoubleClick = () => {
    const next = resetValue ?? mounted.current;
    onChange(clampPanelSize(next, min, max));
  };

  const label =
    name === "side" ? "Resize side panel" : name === "inspect" ? "Resize inspector" : name === "dock" ? "Resize dock" : axis === "x" ? "Resize panel" : "Resize pane";

  return (
    <button
      type="button"
      className="wb-splitter"
      data-axis={axis}
      data-split={name}
      role="separator"
      aria-label={label}
      title={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
    />
  );
}
