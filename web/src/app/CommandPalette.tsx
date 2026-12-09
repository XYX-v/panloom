import { useEffect, useMemo, useRef } from "react";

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
  const inputRef = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const ranked = needle
      ? commands.filter((item) => item.label.toLowerCase().includes(needle) || item.id.toLowerCase().includes(needle) || item.group.toLowerCase().includes(needle))
      : commands;
    return ranked.slice(0, 20);
  }, [commands, query]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div className="palette" data-surface="command-palette" role="dialog" aria-label={lang === "zh" ? "命令面板" : "Command palette"}>
      <div className="palette__panel">
        <input
          ref={inputRef}
          value={query}
          placeholder={lang === "zh" ? "跳转节点 / thread / 区段 / 着色 / 图 / 导出" : "Jump node / thread / region / color / graph / export"}
          aria-label={lang === "zh" ? "命令" : "Command"}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
            if (event.key === "Enter" && hits[0]) {
              event.preventDefault();
              hits[0].run();
              onClose();
            }
          }}
        />
        <ul className="palette__list">
          {hits.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  item.run();
                  onClose();
                }}
              >
                <span className="mono">{item.label}</span>
                <span className="muted">{item.hint ?? item.group}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
