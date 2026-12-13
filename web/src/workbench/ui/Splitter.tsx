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
  live,
}: {
  axis: SplitterAxis;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  reverse?: boolean;
  resetValue?: number;
  name?: string;
  /**
   * While dragging, resize one grid track directly on the DOM (no React render, no custom-property
   * inheritance invalidating every descendant) and commit once on release.
   * `target`: the grid container (`bench` = the shell, `main` = the graph/dock column); `index`
   * counts tracks, negative from the end.
   */
  live?: { target: "bench" | "main"; dir: "columns" | "rows"; index: number };
}) {
  const drag = useRef<{
    origin: number;
    start: number;
    last: number | null;
    el: HTMLElement | null;
    tracks: string[];
  } | null>(null);
  const mounted = useRef(value);

  const applyDelta = (delta: number) => {
    const signed = reverse ? -delta : delta;
    onChange(clampPanelSize(value + signed, min, max));
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    let el: HTMLElement | null = null;
    let tracks: string[] = [];
    if (live) {
      const bench = event.currentTarget.closest<HTMLElement>(".bench");
      el = live.target === "bench" ? bench : (bench?.querySelector<HTMLElement>(".bench__main") ?? null);
      if (el) {
        const computed = getComputedStyle(el);
        tracks = (live.dir === "columns" ? computed.gridTemplateColumns : computed.gridTemplateRows).split(" ").filter(Boolean);
      }
    }
    drag.current = {
      origin: axis === "x" ? event.clientX : event.clientY,
      start: value,
      last: null,
      el,
      tracks,
    };
    event.currentTarget.dataset.dragging = "true";
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    const point = axis === "x" ? event.clientX : event.clientY;
    const delta = point - drag.current.origin;
    const signed = reverse ? -delta : delta;
    const next = clampPanelSize(drag.current.start + signed, min, max);
    const d = drag.current;
    if (live && d.el && d.tracks.length) {
      d.last = next;
      const at = live.index < 0 ? d.tracks.length + live.index : live.index;
      const copy = d.tracks.slice();
      copy[at] = `${next}px`;
      if (live.dir === "columns") d.el.style.gridTemplateColumns = copy.join(" ");
      else d.el.style.gridTemplateRows = copy.join(" ");
      return;
    }
    onChange(next);
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d?.el && live) {
      if (live.dir === "columns") d.el.style.gridTemplateColumns = "";
      else d.el.style.gridTemplateRows = "";
    }
    if (d?.last != null) onChange(d.last);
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
