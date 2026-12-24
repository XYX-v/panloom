import { useCallback, useEffect, useState } from "react";
import type { Lang } from "../content/copy";
import { GUIDE_STEPS, type GuideStep } from "./guide";

const PAD = 8;
const CARD_W = 380;

function placeCard(box: DOMRect | null): { top: number; left: number } {
  const width = Math.min(CARD_W, window.innerWidth - 24);
  const height = 240;
  if (!box) {
    return {
      top: Math.max(16, (window.innerHeight - height) / 2),
      left: Math.max(12, (window.innerWidth - width) / 2),
    };
  }
  let top = box.bottom + 12;
  let left = Math.min(Math.max(12, box.left), window.innerWidth - width - 12);
  if (top + height > window.innerHeight - 12) top = box.top - height - 12;
  if (top < 12) top = 12;
  if (left < 12) left = 12;
  return { top, left };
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
  const step = GUIDE_STEPS[index] ?? GUIDE_STEPS[0]!;
  const last = index === GUIDE_STEPS.length - 1;

  const measure = useCallback(() => {
    if (!step.target) {
      setBox(null);
      return;
    }
    const el = document.querySelector(step.target);
    if (!(el instanceof HTMLElement)) {
      setBox(null);
      return;
    }
    const next = el.getBoundingClientRect();
    if (next.width < 2 && next.height < 2) {
      setBox(null);
      return;
    }
    setBox(next);
  }, [step.target]);

  useEffect(() => {
    onStep(step);
    const id = window.setTimeout(measure, 50);
    return () => window.clearTimeout(id);
  }, [step, onStep, measure]);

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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "ArrowRight" || event.key === "Enter") {
        event.preventDefault();
        if (last) onClose();
        else go(1);
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(-1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, last, onClose]);

  const hole = box
    ? {
        top: Math.max(0, box.top - PAD),
        left: Math.max(0, box.left - PAD),
        width: box.width + PAD * 2,
        height: box.height + PAD * 2,
      }
    : null;
  const shades = hole
    ? [
        { top: 0, left: 0, right: 0, height: hole.top },
        { top: hole.top + hole.height, left: 0, right: 0, bottom: 0 },
        { top: hole.top, left: 0, width: hole.left, height: hole.height },
        { top: hole.top, left: hole.left + hole.width, right: 0, height: hole.height },
      ]
    : [{ top: 0, left: 0, right: 0, bottom: 0 }];
  const card = placeCard(box);
  const n = index + 1;
  const total = GUIDE_STEPS.length;

  return (
    <div className="guide" data-surface="guide" data-guide-step={step.id} role="dialog" aria-modal="true" aria-labelledby="guide-title">
      {shades.map((style, i) => (
        <div key={i} className="guide__mask" style={style} />
      ))}
      {hole ? <div className="guide__hole" style={hole} /> : null}
      <div className="guide__card" style={{ top: card.top, left: card.left }}>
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
        <div className="guide__nav">
          <button type="button" className="btn btn--quiet" disabled={index === 0} onClick={() => go(-1)}>
            {lang === "zh" ? "上一步" : "Back"}
          </button>
          <button type="button" className="btn" data-guide-next onClick={() => (last ? onClose() : go(1))}>
            {last ? (lang === "zh" ? "完成" : "Done") : lang === "zh" ? "下一步" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
