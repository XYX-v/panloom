import { useRef, type KeyboardEvent } from "react";
import { Icon, type IconName } from "./Icon";

export type TabsVariant = "line" | "segment";
export type TabsSize = "sm" | "md";

export interface TabItem {
  key: string;
  label: string;
  icon?: IconName;
  badge?: string | number;
}

export function Tabs({
  value,
  onChange,
  items,
  variant = "line",
  size = "md",
}: {
  value: string;
  onChange: (key: string) => void;
  items: TabItem[];
  variant?: TabsVariant;
  size?: TabsSize;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  const move = (from: number, delta: number) => {
    if (items.length === 0) return;
    const next = (from + delta + items.length) % items.length;
    const item = items[next];
    if (!item) return;
    onChange(item.key);
    const node = listRef.current?.querySelector<HTMLElement>(`[data-tab="${item.key}"]`);
    node?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = items.findIndex((item) => item.key === value);
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      move(index < 0 ? 0 : index, 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      move(index < 0 ? 0 : index, -1);
    } else if (event.key === "Home") {
      event.preventDefault();
      move(0, 0);
    } else if (event.key === "End") {
      event.preventDefault();
      move(items.length - 1, 0);
    }
  };

  return (
    <div
      ref={listRef}
      className={`wb-tabs wb-tabs--${variant} wb-tabs--${size}`}
      role="tablist"
      data-variant={variant}
      data-size={size}
      onKeyDown={onKeyDown}
    >
      {items.map((item) => {
        const selected = item.key === value;
        return (
          <button
            key={item.key}
            type="button"
            className="wb-tab"
            role="tab"
            data-tab={item.key}
            aria-label={item.label}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.key)}
          >
            {item.icon ? <Icon name={item.icon} size={size === "sm" ? 14 : 16} /> : null}
            <span>{item.label}</span>
            {item.badge != null && item.badge !== "" ? <span className="wb-tab__badge">{item.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
