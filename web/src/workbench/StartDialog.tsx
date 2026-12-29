import { useEffect, useRef } from "react";
import type { Lang } from "../content/copy";
import { Icon, type IconName } from "./ui/Icon";

export interface StartCard {
  key: string;
  icon: IconName;
  title: string;
  body: string;
  onClick: () => void;
}

/** "Where do I begin": one card per thing a user can actually finish here. */
export function StartDialog({ lang, cards, onClose }: { lang: Lang; cards: StartCard[]; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const zh = lang === "zh";

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLButtonElement>(".wb-start__card")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (document.body.classList.contains("guide-on")) return;
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...(panel.current?.querySelectorAll<HTMLElement>("button, a[href]") ?? [])];
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="wb-modal"
      data-surface="start"
      onClick={() => {
        if (!document.body.classList.contains("guide-on")) onClose();
      }}
    >
      <div
        ref={panel}
        className="wb-modal__panel wb-start"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wb-start-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="wb-modal__head">
          <div>
            <h2 id="wb-start-title">{zh ? "你想做什么？" : "What do you want to do?"}</h2>
            <p>{zh ? "选一项，工作台会直接带你到那一步。" : "Pick one and the workbench takes you there."}</p>
          </div>
          <button
            type="button"
            className="wb-icon-btn"
            onClick={() => {
              if (!document.body.classList.contains("guide-on")) onClose();
            }}
            aria-label={zh ? "关闭" : "Close"}
            title={zh ? "关闭" : "Close"}
          >
            <Icon name="x" />
          </button>
        </header>
        <div className="wb-start__grid">
          {cards.map((card, i) => (
            <button
              key={card.key}
              type="button"
              className="wb-start__card"
              style={{ animationDelay: `${i * 35}ms` }}
              data-start={card.key}
              onClick={() => {
                if (document.body.classList.contains("guide-on")) return;
                onClose();
                card.onClick();
              }}
            >
              <span className="wb-start__icon">
                <Icon name={card.icon} />
              </span>
              <span className="wb-start__title">{card.title}</span>
              <span className="wb-start__body">{card.body}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Shown when the clipboard is blocked, so "share" never fails silently. */
export function ShareDialog({ lang, url, onClose }: { lang: Lang; url: string; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const zh = lang === "zh";
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="wb-modal" data-surface="share" onClick={onClose}>
      <div className="wb-modal__panel" role="dialog" aria-modal="true" aria-label={zh ? "分享链接" : "Share link"} onClick={(event) => event.stopPropagation()}>
        <header className="wb-modal__head">
          <div>
            <h2>{zh ? "浏览器不让自动复制" : "The browser blocked auto-copy"}</h2>
            <p>{zh ? "链接已选中，按 Ctrl+C 复制。" : "The link is selected. Press Ctrl+C."}</p>
          </div>
          <button type="button" className="wb-icon-btn" onClick={onClose} aria-label={zh ? "关闭" : "Close"}>
            <Icon name="x" />
          </button>
        </header>
        <input ref={input} className="wb-modal__url" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
      </div>
    </div>
  );
}
