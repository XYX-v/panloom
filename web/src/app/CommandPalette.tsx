import { useEffect, useMemo, useRef, useState } from "react";
import { useDialogFocus } from "../workbench/ui/useDialogFocus";

export interface PaletteCommand {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

export function CommandPalette({
  open,
  query,
  onQuery,
  commands,
  onClose,
  lang,
}: {
  open: boolean;
  query: string;
  onQuery: (value: string) => void;
  commands: PaletteCommand[];
  onClose: () => void;
  lang: "zh" | "en";
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);
  useDialogFocus(open, rootRef, onClose, inputRef);

  const hits = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const ranked = needle
      ? commands.filter((item) => item.label.toLowerCase().includes(needle) || item.id.toLowerCase().includes(needle) || item.group.toLowerCase().includes(needle))
      : commands;
    return ranked.slice(0, 50);
  }, [commands, query]);

  const current = Math.min(active, Math.max(0, hits.length - 1));

  useEffect(() => setActive(0), [query, open]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current]);

  if (!open) return null;

  // Close first so focus is back on the opener before the command moves it.
  const run = (item: PaletteCommand) => {
    onClose();
    item.run();
  };

  return (
    <div className="palette" data-surface="command-palette" role="dialog" aria-modal="true" aria-label={lang === "zh" ? "命令面板" : "Command palette"} ref={rootRef}>
      <div className="palette__panel">
        <input
          ref={inputRef}
          value={query}
          placeholder={lang === "zh" ? "搜基因 / 单倍型 / 节点 / 区段 / 着色 / 导出" : "Gene / haplotype / node / region / color / export"}
          aria-label={lang === "zh" ? "命令" : "Command"}
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls="palette-list"
          aria-activedescendant={hits.length ? `palette-option-${current}` : undefined}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const step = event.key === "ArrowDown" ? 1 : -1;
              if (hits.length) setActive((current + step + hits.length) % hits.length);
            } else if (event.key === "Enter") {
              event.preventDefault();
              const item = hits[current];
              if (item) run(item);
            }
          }}
        />
        <ul className="palette__list" id="palette-list" role="listbox" ref={listRef}>
          {hits.map((item, index) => (
            <li key={item.id} role="presentation">
              <button
                type="button"
                id={`palette-option-${index}`}
                role="option"
                tabIndex={-1}
                aria-selected={index === current}
                className={index === current ? "is-active" : undefined}
                onMouseMove={() => setActive(index)}
                onClick={() => run(item)}
              >
                <span className="mono">{item.label}</span>
                <span className="muted">{item.hint ?? item.group}</span>
              </button>
            </li>
          ))}
        </ul>
        {!hits.length ? (
          <p className="palette__empty" role="status" data-surface="palette-empty">
            {lang === "zh" ? `没有匹配「${query.trim()}」` : `No matches for “${query.trim()}”`}
          </p>
        ) : null}
      </div>
    </div>
  );
}
