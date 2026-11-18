import type { PointerEvent as ReactPointerEvent } from "react";

export function bindDrag(apply: (dx: number, dy: number) => void) {
  return (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const x0 = event.clientX;
    const y0 = event.clientY;
    document.body.classList.add("is-dragging");
    const move = (ev: PointerEvent) => apply(ev.clientX - x0, ev.clientY - y0);
    const up = () => {
      document.body.classList.remove("is-dragging");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
}
