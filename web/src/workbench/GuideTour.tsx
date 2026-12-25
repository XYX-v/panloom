import { useCallback, useEffect, useState } from "react";
import type { Lang } from "../content/copy";
import { GUIDE_STEPS, type GuideStep } from "./guide";

const PAD = 6;

function visible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const box = el.getBoundingClientRect();
  return box.width >= 2 && box.height >= 2;
}

function hintPos(hole: { top: number; left: number; width: number; height: number }): { top: number; left: number } {
  const top = hole.top + hole.height + 8;
  if (top + 28 < window.innerHeight - 12) return { top, left: hole.left };
  return { top: Math.max(12, hole.top - 28), left: hole.left };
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
  const step = GUIDE_STEPS[index] ?? GUIDE_STEPS[0]!;
  const last = index === GUIDE_STEPS.length - 1;
  const needClick = Boolean(step.target) && step.needClick !== false;
  const waiting = needClick && !clicked && !missing;

  const measure = useCallback(() => {
    if (!step.target) {
      setBox(null);
      return;
    }
    const el = document.querySelector(step.target);
    if (!visible(el)) {
      setBox(null);
      return;
    }
    setBox(el.getBoundingClientRect());
  }, [step.target]);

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
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure]);

  useEffect(() => {
    if (!needClick || !step.target) return;
    const onClick = (event: MouseEvent) => {
      const el = document.querySelector(step.target);
      const node = event.target;
      if (!(el instanceof HTMLElement) || !(node instanceof Node)) return;
      if (el === node || el.contains(node)) setClicked(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [needClick, step.target]);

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
  const point = hole ? hintPos(hole) : null;
  const n = index + 1;
  const total = GUIDE_STEPS.length;
  const body = clicked && step.after ? (lang === "zh" ? step.after.zh : step.after.en) : lang === "zh" ? step.body.zh : step.body.en;

  return (
    <div className="guide" data-surface="guide" data-guide-step={step.id} data-guide-wait={waiting ? "1" : "0"} role="dialog" aria-modal="true" aria-labelledby="guide-title">
      {shades.map((style, i) => (
        <div key={i} className="guide__mask" style={style} />
      ))}
      {hole ? <div className={waiting ? "guide__hole is-live" : "guide__hole"} style={hole} /> : null}
      {point && waiting ? (
        <div className="guide__point" style={point}>
          {lang === "zh" ? "点这里" : "Click here"}
        </div>
      ) : null}
      <div className="guide__card">
        <div className="guide__meta">
          <span className="guide__count">
            {n} / {total}
            {waiting ? (lang === "zh" ? " · 请点圈内" : " · click the circle") : ""}
          </span>
          <button type="button" className="btn btn--quiet" data-guide-skip onClick={onClose}>
            {lang === "zh" ? "跳过" : "Skip"}
          </button>
        </div>
        <h2 id="guide-title">{lang === "zh" ? step.title.zh : step.title.en}</h2>
        <p>{body}</p>
        <div className="guide__nav">
          <button type="button" className="btn btn--quiet" disabled={index === 0} onClick={() => go(-1)}>
            {lang === "zh" ? "上一步" : "Back"}
          </button>
          <button type="button" className="btn" data-guide-next disabled={waiting && !last} onClick={() => (last ? onClose() : go(1))}>
            {last ? (lang === "zh" ? "完成" : "Done") : waiting ? (lang === "zh" ? "先点圈内" : "Click first") : lang === "zh" ? "下一步" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
