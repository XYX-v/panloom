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

function clamp(n: number, lo: number, hi: number) {
  return Math.min(Math.max(n, lo), hi);
}

function placeCard(
  hole: { top: number; left: number; width: number; height: number },
  size: { w: number; h: number },
  prefer?: Side,
): { top: number; left: number; side: Side; arrow: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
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
  const [lookBox, setLookBox] = useState<DOMRect | null>(null);
  const [clicked, setClicked] = useState(false);
  const [missing, setMissing] = useState(false);
  const [cardSize, setCardSize] = useState({ w: CARD_W, h: 140 });
  const cardRef = useRef<HTMLDivElement>(null);
  const step = GUIDE_STEPS[index] ?? GUIDE_STEPS[0]!;
  const last = index === GUIDE_STEPS.length - 1;
  const needClick = Boolean(step.target) && step.needClick !== false;
  const autoNext = step.autoNext !== false;
  const waiting = needClick && !clicked && !missing;
  const goRef = useRef<(delta: number) => void>(() => undefined);

  const measure = useCallback(() => {
    if (step.target) {
      const el = document.querySelector(step.target);
      if (visible(el)) {
        el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
        setBox(el.getBoundingClientRect());
      } else {
        setBox(null);
      }
    } else {
      setBox(null);
    }
    if (step.lookAt) {
      const el = document.querySelector(step.lookAt);
      setLookBox(visible(el) ? el.getBoundingClientRect() : null);
    } else {
      setLookBox(null);
    }
  }, [step.target, step.lookAt]);

  useEffect(() => {
    document.body.classList.add("guide-on");
    return () => document.body.classList.remove("guide-on");
  }, []);

  useEffect(() => {
    setClicked(false);
    setMissing(false);
    onStep(step);
    const id = window.setTimeout(measure, 60);
    const id2 = window.setTimeout(measure, 280);
    const miss = window.setTimeout(() => {
      if (step.target && !visible(document.querySelector(step.target))) setMissing(true);
    }, 1200);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(id2);
      window.clearTimeout(miss);
    };
  }, [step, onStep, measure]);

  useEffect(() => {
    if (!clicked) return;
    const id = window.setTimeout(measure, 80);
    const id2 = window.setTimeout(measure, 420);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(id2);
    };
  }, [clicked, measure]);

  useLayoutEffect(() => {
    const node = cardRef.current;
    if (!node) return;
    const next = { w: node.offsetWidth, h: node.offsetHeight };
    if (next.w !== cardSize.w || next.h !== cardSize.h) setCardSize(next);
  }, [index, waiting, clicked, cardSize.h, cardSize.w]);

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
      document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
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
  goRef.current = go;

  useEffect(() => {
    if (!needClick || !step.target) return;
    let advance: number | undefined;
    const onClick = (event: MouseEvent) => {
      const el = document.querySelector(step.target);
      const node = event.target;
      if (!(el instanceof HTMLElement) || !(node instanceof Node)) return;
      if (el !== node && !el.contains(node)) return;
      setClicked(true);
      if (autoNext && !last) {
        advance = window.setTimeout(() => goRef.current(1), step.lookAt ? 900 : 480);
      }
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      if (advance) window.clearTimeout(advance);
    };
  }, [needClick, step.target, step.lookAt, autoNext, last]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === "ArrowRight" || event.key === "Enter") {
        if (waiting) return;
        event.preventDefault();
        event.stopPropagation();
        if (last) onClose();
        else go(1);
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
  }, [go, last, onClose, waiting]);

  const toHole = (rect: DOMRect, pad = PAD) => ({
    top: Math.max(0, rect.top - pad),
    left: Math.max(0, rect.left - pad),
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
  });
  const hole = box ? toHole(box) : null;
  const look = lookBox ? toHole(lookBox, 4) : null;
  const sameLook = Boolean(hole && look && Math.abs(hole.top - look.top) < 8 && Math.abs(hole.left - look.left) < 8 && Math.abs(hole.width - look.width) < 24);
  const lookHole = look && !sameLook ? look : null;
  const anchor = clicked && lookHole ? lookHole : hole;
  const pop = anchor ? placeCard(anchor, cardSize, clicked && lookHole ? "left" : step.side) : null;
  const n = index + 1;
  const total = GUIDE_STEPS.length;
  const nextLabel = last
    ? lang === "zh"
      ? "完成"
      : "Done"
    : waiting
      ? lang === "zh"
        ? "点高亮按钮"
        : "Click highlight"
      : lang === "zh"
        ? "下一步"
        : "Next";

  return (
    <div className="guide-root" data-surface="guide" data-guide-step={step.id} data-guide-wait={waiting ? "1" : "0"} role="dialog" aria-modal="true" aria-labelledby="guide-title">
      <div className="guide" aria-hidden="true">
      {hole ? <div className={waiting ? "guide__hole is-live" : "guide__hole"} style={hole} /> : null}
      {lookHole ? <div className={clicked ? "guide__hole is-look is-live" : "guide__hole is-look"} style={lookHole} /> : null}
      </div>
      {!step.target || hole || missing ? (
      <div
        ref={cardRef}
        className={anchor ? "guide__card" : "guide__card is-center"}
        data-side={pop?.side ?? "bottom"}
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
        <h2 id="guide-title">{lang === "zh" ? step.title.zh : step.title.en}</h2>
        <p>{lang === "zh" ? step.body.zh : step.body.en}</p>
        {waiting ? (
          <p className="guide__instruction">
            <span className="guide__dot" aria-hidden="true" />
            {lookHole
              ? lang === "zh"
                ? "点实线圈，看虚线圈怎么变"
                : "Click the solid ring; watch the dashed ring"
              : lang === "zh"
                ? "点高亮的按钮"
                : "Click the highlighted control"}
          </p>
        ) : clicked && lookHole ? (
          <p className="guide__instruction">
            <span className="guide__dot" aria-hidden="true" />
            {lang === "zh" ? "变化在虚线圈里" : "The change is inside the dashed ring"}
          </p>
        ) : null}
        <div className="guide__nav">
          <button type="button" className="btn btn--quiet" disabled={index === 0} onClick={() => go(-1)}>
            {lang === "zh" ? "上一步" : "Back"}
          </button>
          <button type="button" className="btn" data-guide-next disabled={waiting && !last} onClick={() => (last ? onClose() : go(1))}>
            {nextLabel}
          </button>
        </div>
      </div>
      ) : null}
    </div>
  );
}
