import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang } from "../content/copy";
import { GUIDE_STEPS, type GuideAction, type GuideStep } from "./guide";

const PAD = 8;
const CARD_W = 400;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const id = window.setTimeout(() => resolve(), ms);
    const onAbort = () => {
      window.clearTimeout(id);
      reject(new DOMException("aborted", "AbortError"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function visible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const box = el.getBoundingClientRect();
  return box.width >= 2 && box.height >= 2;
}

async function waitEl(sel: string, signal: AbortSignal, timeout = 2400): Promise<HTMLElement | null> {
  const start = Date.now();
  while (!signal.aborted) {
    const el = document.querySelector(sel);
    if (visible(el) && !(el instanceof HTMLButtonElement && el.disabled)) return el;
    if (Date.now() - start > timeout) return visible(el) ? el : null;
    await sleep(40, signal);
  }
  return null;
}

function setInputValue(el: HTMLInputElement, text: string) {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  proto?.set?.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

async function runAction(action: GuideAction, signal: AbortSignal): Promise<void> {
  if (action.type === "wait") {
    await sleep(action.ms, signal);
    return;
  }
  if (action.type === "type") {
    const el = await waitEl(action.sel, signal);
    if (el instanceof HTMLInputElement) {
      el.focus();
      setInputValue(el, action.text);
    }
    await sleep(action.after ?? 200, signal);
    return;
  }
  const el = await waitEl(action.sel, signal, action.optional ? 1600 : 2400);
  if (!el) {
    if (action.optional) return;
    return;
  }
  el.click();
  await sleep(action.after ?? 240, signal);
}

function placeCard(box: DOMRect | null): { top: number; left: number } {
  const width = Math.min(CARD_W, window.innerWidth - 24);
  const height = 280;
  if (!box) {
    return {
      top: Math.max(16, (window.innerHeight - height) / 2),
      left: Math.max(12, (window.innerWidth - width) / 2),
    };
  }
  const right = box.right + 12;
  if (right + width <= window.innerWidth - 12) {
    return { top: Math.min(Math.max(12, box.top), window.innerHeight - height - 12), left: right };
  }
  const leftOf = box.left - width - 12;
  if (leftOf >= 12) {
    return { top: Math.min(Math.max(12, box.top), window.innerHeight - height - 12), left: leftOf };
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
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const step = GUIDE_STEPS[index] ?? GUIDE_STEPS[0]!;
  const last = index === GUIDE_STEPS.length - 1;
  const busyRef = useRef(false);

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
    onStep(step);
    const ac = new AbortController();
    busyRef.current = true;
    setBusy(true);
    setLive(Boolean(step.actions?.length));
    const id = window.setTimeout(measure, 50);
    void (async () => {
      try {
        await sleep(70, ac.signal);
        for (const action of step.actions ?? []) {
          if (ac.signal.aborted) return;
          await runAction(action, ac.signal);
          measure();
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) throw err;
      } finally {
        if (!ac.signal.aborted) {
          busyRef.current = false;
          setBusy(false);
          setLive(false);
          measure();
        }
      }
    })();
    return () => {
      ac.abort();
      window.clearTimeout(id);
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

  const go = useCallback(
    (delta: number) => {
      if (busyRef.current && delta > 0) return;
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
        if (busyRef.current) return;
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
    <div className="guide" data-surface="guide" data-guide-step={step.id} data-guide-busy={busy ? "1" : "0"} role="dialog" aria-modal="true" aria-labelledby="guide-title">
      {shades.map((style, i) => (
        <div key={i} className="guide__mask" style={style} />
      ))}
      {hole ? <div className={live ? "guide__hole is-live" : "guide__hole"} style={hole} /> : null}
      <div className="guide__card" style={{ top: card.top, left: card.left }}>
        <div className="guide__meta">
          <span className="guide__count">
            {n} / {total}
            {busy ? (lang === "zh" ? " · 演示中" : " · demo") : ""}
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
          <button type="button" className="btn" data-guide-next disabled={busy && !last} onClick={() => (last ? onClose() : go(1))}>
            {last ? (lang === "zh" ? "完成" : "Done") : lang === "zh" ? "下一步" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
