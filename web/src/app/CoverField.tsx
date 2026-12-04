import { useEffect, useRef } from "react";

/** Pointer-tracking warp threads on the cover. Still when reduced-motion. */
export function CoverField() {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.motion === "off") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) return;

    let frame = 0;
    let targetX = 0.5;
    let targetY = 0.5;
    let x = 0.5;
    let y = 0.5;

    const onMove = (event: PointerEvent) => {
      targetX = event.clientX / Math.max(window.innerWidth, 1);
      targetY = event.clientY / Math.max(window.innerHeight, 1);
    };

    const tick = () => {
      x += (targetX - x) * 0.08;
      y += (targetY - y) * 0.08;
      const node = ref.current;
      if (node) {
        node.style.setProperty("--mx", x.toFixed(4));
        node.style.setProperty("--my", y.toFixed(4));
      }
      frame = window.requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <svg className="cover-field" ref={ref} viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path className="cover-field__a" d="M-40 520 C 180 480, 260 220, 520 260 S 820 540, 1240 300" />
      <path className="cover-field__b" d="M-20 280 C 220 340, 400 120, 640 210 S 960 410, 1240 180" />
      <path className="cover-field__c" d="M-40 640 C 300 600, 480 420, 720 480 S 980 620, 1240 520" />
    </svg>
  );
}
