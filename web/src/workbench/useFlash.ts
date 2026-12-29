import { useEffect, useRef } from "react";

/** Pulse a ring around the region that just changed, so a click is never silent. */
export function flash(selector: string): void {
  if (typeof document === "undefined") return;
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return;
  el.classList.remove("is-fresh");
  // Restart the animation when the same region changes twice in a row.
  void el.offsetWidth;
  el.classList.add("is-fresh");
  window.setTimeout(() => el.classList.remove("is-fresh"), 1000);
}

/** Clicking what is already selected changes nothing, so point at what it controls. */
export function echoSelected(target: EventTarget | null): void {
  if (!(target instanceof Element)) return;
  if (target.closest('[data-guide-btn="fit"], .wb-seg__btn[aria-checked="true"], .wb-color-row[aria-checked="true"]')) {
    flash(".bench__canvas");
    return;
  }
  const tab = target.closest('.wb-tab[aria-selected="true"]');
  if (!tab) return;
  flash(tab.closest(".bench__bottom") ? ".bench__bottom" : tab.closest(".bench__detail") ? ".bench__detail" : ".bench__canvas");
}

export function useFlash(selector: string, key: unknown): void {
  const first = useRef(true);
  const previous = useRef(key);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      previous.current = key;
      return;
    }
    if (Object.is(previous.current, key)) return;
    previous.current = key;
    flash(selector);
  }, [selector, key]);
}
