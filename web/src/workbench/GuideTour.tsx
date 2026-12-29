import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Lang } from "../content/copy";
import { GUIDE_STEPS, type GuideSide, type GuideStep } from "./guide";

const PAD = 6;
const GAP = 14;
const MARGIN = 12;
const CARD_W = 280;

type Side = GuideSide;

function visible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const box = el.getBoundingClientRect();
  return box.width >= 2 && box.height >= 2;
}

function clickable(el: Element | null): el is HTMLElement {
  if (!visible(el)) return false;
  if (el instanceof HTMLButtonElement && el.disabled) return false;
  if (el.getAttribute("aria-disabled") === "true") return false;
  return true;
}

function asList(value?: string | string[]): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function firstVisible(selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (visible(el)) return el;
  }
  return null;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(Math.max(n, lo), hi);
}

function toHole(rect: DOMRect, pad = PAD) {
  return {
    top: Math.max(0, rect.top - pad),
    left: Math.max(0, rect.left - pad),
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
  };
}

function placeCard(
  hole: { top: number; left: number; width: number; height: number },
  size: { w: number; h: number },
  prefer?: Side,
): { top: number; left: number; side: Side; arrow: number } {
  const vw = window.visualViewport?.width ?? window.innerWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const w = size.w;
  const h = size.h;
  const space: Record<Side, number> = {
    bottom: vh - (hole.top + hole.height) - MARGIN,
    top: hole.top - MARGIN,
    right: vw - (hole.left + hole.width) - MARGIN,
    left: hole.left - MARGIN,
  };
  const order: Side[] = prefer ? [prefer, "bottom", "top", "right", "left"] : ["bottom", "top", "right", "left"];
  const seen = new Set<Side>();
  const ranked = order.filter((side) => {
    if (seen.has(side)) return false;
    seen.add(side);
    return true;
  });
  const side = ranked.find((s) => space[s] >= h + GAP) ?? [...ranked].sort((a, b) => space[b] - space[a])[0] ?? "bottom";

  const cx = hole.left + hole.width / 2;
  const cy = hole.top + hole.height / 2;
  const startX = cx < vw / 3 ? hole.left : cx > (2 * vw) / 3 ? hole.left + hole.width - w : cx - w / 2;
  const startY = cy < vh / 3 ? hole.top : cy > (2 * vh) / 3 ? hole.top + hole.height - h : cy - h / 2;

  let top: number;
  let left: number;
  if (side === "bottom") {
    top = hole.top + hole.height + GAP;
    left = startX;
  } else if (side === "top") {
    top = hole.top - h - GAP;
    left = startX;
  } else if (side === "right") {
    left = hole.left + hole.width + GAP;
    top = startY;
  } else {
    left = hole.left - w - GAP;
    top = startY;
  }
  left = clamp(left, MARGIN, Math.max(MARGIN, vw - w - MARGIN));
  top = clamp(top, MARGIN, Math.max(MARGIN, vh - h - MARGIN));

  const arrow = side === "top" || side === "bottom" ? clamp(cx - left, 16, w - 16) : clamp(cy - top, 16, h - 16);
  return { top, left, side, arrow };
}

export function GuideTour({
  lang,
  onStep,
  onClose,
}: {
  lang: Lang;
  onStep: (step: GuideStep) => void;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [clicked, setClicked] = useState(false);
  const [missing, setMissing] = useState(false);
  const [cardSize, setCardSize] = useState({ w: CARD_W, h: 140 });
  const cardRef = useRef<HTMLDivElement>(null);
  const step = GUIDE_STEPS[index] ?? GUIDE_STEPS[0]!;
  const last = index === GUIDE_STEPS.length - 1;
  const needClick = Boolean(step.target) && step.needClick !== false;
  const looking = needClick && clicked && Boolean(step.lookAt);
  const waiting = needClick && !clicked && !missing;
  const copy = looking && step.after ? step.after : { title: step.title, body: step.body };

  const measure = useCallback(() => {
    // While looking, only the opened result counts. Falling back to the canvas frames the wrong place.
    const selectors = looking ? asList(step.lookAt) : step.target ? [step.target] : [];
    if (selectors.length === 0) {
      setBox(null);
      return;
    }
    const el = firstVisible(selectors.filter(Boolean));
    // Keep the previous hole until the next target is on screen, so the card does not jump to the center.
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const fullyVisible = rect.top >= 0 && rect.left >= 0 && rect.bottom <= vh && rect.right <= vw;
    if (!fullyVisible) el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: looking ? "smooth" : "auto" });
    const next = el.getBoundingClientRect();
    // Menus and the start page open with a short scale animation. Keep the hole on the moving box.
    setBox((prev) => {
      if (
        prev &&
        Math.abs(prev.top - next.top) < 0.4 &&
        Math.abs(prev.left - next.left) < 0.4 &&
        Math.abs(prev.width - next.width) < 0.4 &&
        Math.abs(prev.height - next.height) < 0.4
      ) {
        return prev;
      }
      return next;
    });
  }, [looking, step.lookAt, step.target]);

  useEffect(() => {
    document.body.classList.add("guide-on");
    return () => document.body.classList.remove("guide-on");
  }, []);

  useLayoutEffect(() => {
    setClicked(false);
    setMissing(false);
    // Close a menu left open by the previous step, after this step is already showing.
    document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    const search = document.querySelector("[data-surface=search]");
    if (search instanceof HTMLElement) search.blur();
    window.dispatchEvent(new Event("panloom-dismiss"));
    onStep(step);
  }, [step, onStep]);

  // Measure before paint. A delayed measure leaves the previous step's hole on screen.
  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const id = window.setTimeout(measure, 60);
    const id2 = window.setTimeout(measure, 280);
    const miss = window.setTimeout(() => {
      if (step.target && !clickable(document.querySelector(step.target))) setMissing(true);
    }, 1200);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(id2);
      window.clearTimeout(miss);
    };
  }, [step, measure]);

  useEffect(() => {
    if (!clicked) return;
    const id = window.setTimeout(measure, 80);
    const id2 = window.setTimeout(measure, 360);
    const id3 = window.setTimeout(measure, 700);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(id2);
      window.clearTimeout(id3);
    };
  }, [clicked, measure]);

  // Pop-in lasts about 160ms, and the start cards keep rising for 220ms. Follow until they settle.
  useEffect(() => {
    const started = performance.now();
    let raf = 0;
    const tick = () => {
      measure();
      if (performance.now() - started < 480) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [measure, clicked]);

  // A blank click closes the menu the step is asking the user to look at. Open it again.
  useEffect(() => {
    if (!looking) return;
    let busy = false;
    let cancelled = false;
    const restore = () => {
      if (cancelled || busy) return;
      if (firstVisible(asList(step.lookAt))) {
        measure();
        return;
      }
      const target = document.querySelector(step.target);
      if (!clickable(target)) return;
      busy = true;
      // A focused search box does not fire focus again, so the list stays shut.
      if (step.target.includes("search")) {
        target.blur();
        target.focus({ preventScroll: true });
      } else {
        target.click();
        target.focus({ preventScroll: true });
      }
      window.setTimeout(() => {
        busy = false;
        measure();
      }, 160);
    };
    const observer = new MutationObserver(() => {
      if (!cancelled && !firstVisible(asList(step.lookAt))) window.setTimeout(restore, 0);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const retry = window.setInterval(() => {
      if (!cancelled && !firstVisible(asList(step.lookAt))) restore();
    }, 280);
    return () => {
      cancelled = true;
      observer.disconnect();
      window.clearInterval(retry);
    };
  }, [looking, measure, step.lookAt, step.target]);

  useLayoutEffect(() => {
    const node = cardRef.current;
    if (!node) return;
    const next = { w: node.offsetWidth, h: node.offsetHeight };
    if (next.w !== cardSize.w || next.h !== cardSize.h) setCardSize(next);
    const rect = node.getBoundingClientRect();
    const vw = window.visualViewport?.width ?? window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    let left = rect.left;
    let top = rect.top;
    if (rect.right > vw - MARGIN) left -= rect.right - (vw - MARGIN);
    if (left < MARGIN) left = MARGIN;
    if (rect.bottom > vh - MARGIN) top -= rect.bottom - (vh - MARGIN);
    if (top < MARGIN) top = MARGIN;
    if (Math.abs(left - rect.left) > 0.5) node.style.left = `${Math.round(left)}px`;
    if (Math.abs(top - rect.top) > 0.5) node.style.top = `${Math.round(top)}px`;
  }, [index, waiting, looking, cardSize.h, cardSize.w, copy.title.zh]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure]);

  const go = useCallback(
    (delta: number) => {
      setClicked(false);
      setMissing(false);
      setIndex((cur) => {
        const next = cur + delta;
        if (next < 0) return 0;
        if (next >= GUIDE_STEPS.length) {
          onClose();
          return cur;
        }
        return next;
      });
    },
    [onClose],
  );

  const playTarget = useCallback(() => {
    const el = document.querySelector(step.target);
    if (clickable(el)) {
      el.click();
      el.focus({ preventScroll: true });
      setClicked(true);
      return true;
    }
    setMissing(true);
    return false;
  }, [step.target]);

  const onNext = useCallback(() => {
    if (last) {
      onClose();
      return;
    }
    if (waiting) {
      if (playTarget()) return;
      go(1);
      return;
    }
    go(1);
  }, [go, last, onClose, playTarget, waiting]);

  useEffect(() => {
    if (!needClick || !step.target) return;
    const onClick = (event: MouseEvent) => {
      const el = document.querySelector(step.target);
      const node = event.target;
      if (!(el instanceof HTMLElement) || !(node instanceof Node)) return;
      if (el !== node && !el.contains(node)) return;
      setClicked(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [needClick, step.target]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === "ArrowRight" || event.key === "Enter") {
        if (event.key === "Enter" && event.target instanceof HTMLElement && event.target.closest("[data-guide-next]")) return;
        event.preventDefault();
        event.stopPropagation();
        onNext();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        go(-1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, onClose, onNext]);

  const hole = box ? toHole(box, looking ? 4 : PAD) : null;
  const pop = hole ? placeCard(hole, cardSize, looking ? step.lookSide : step.side) : null;
  const n = index + 1;
  const total = GUIDE_STEPS.length;
  const nextLabel = last ? (lang === "zh" ? "完成" : "Done") : lang === "zh" ? "下一步" : "Next";

  return (
    <div className="guide-root" data-surface="guide" data-guide-step={step.id} data-guide-wait={waiting ? "1" : "0"} data-guide-look={looking ? "1" : "0"} role="dialog" aria-modal="true" aria-labelledby="guide-title">
      <div className="guide" aria-hidden="true">
        {hole ? <div className={waiting ? "guide__hole is-live" : looking ? "guide__hole is-look" : "guide__hole"} style={hole} /> : null}
      </div>
      <div
          ref={cardRef}
          className={hole ? "guide__card" : "guide__card is-center"}
          data-side={pop?.side ?? "bottom"}
          data-half={hole && hole.top + hole.height / 2 > window.innerHeight / 2 ? "low" : "high"}
          data-mode={waiting ? "wait" : looking ? "look" : missing ? "skip" : "next"}
          style={
            pop
              ? ({
                  top: pop.top,
                  left: pop.left,
                  ["--guide-arrow" as string]: `${pop.arrow}px`,
                } as CSSProperties)
              : undefined
          }
        >
          <div className="guide__arrow" aria-hidden="true" />
          <div className="guide__meta">
            <span className="guide__count">
              {n} / {total}
            </span>
            <button type="button" className="btn btn--quiet" data-guide-skip onClick={onClose}>
              {lang === "zh" ? "跳过" : "Skip"}
            </button>
          </div>
          <h2 id="guide-title">{lang === "zh" ? copy.title.zh : copy.title.en}</h2>
          <p>{lang === "zh" ? copy.body.zh : copy.body.en}</p>
          {waiting ? (
            <p className="guide__instruction">
              <span className="guide__dot" aria-hidden="true" />
              {lang === "zh" ? "点圈里的按钮，或点下一步代你点" : "Click the circle, or press Next to click it"}
            </p>
          ) : looking ? (
            <p className="guide__instruction">
              <span className="guide__dot" aria-hidden="true" />
              {lang === "zh" ? "看圈住的变化，看完点下一步" : "Look at the circled change, then press Next"}
            </p>
          ) : missing ? (
            <p className="guide__instruction">
              {lang === "zh" ? "这一项现在点不了，直接下一步。" : "This control isn’t available. Press Next."}
            </p>
          ) : null}
          <div className="guide__nav">
            <button type="button" className="btn btn--quiet" disabled={index === 0} onClick={() => go(-1)}>
              {lang === "zh" ? "上一步" : "Back"}
            </button>
            <button type="button" className="btn" data-guide-next onClick={onNext}>
              {nextLabel}
            </button>
          </div>
      </div>
    </div>
  );
}
