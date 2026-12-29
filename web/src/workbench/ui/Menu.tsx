import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";

export type MenuAlign = "start" | "end";

export interface MenuItem {
  key: string;
  label: string;
  hint?: string;
  icon?: IconName;
  onSelect?: () => void;
  disabled?: boolean;
  separator?: boolean;
}

function enabledItems(items: MenuItem[]): MenuItem[] {
  return items.filter((item) => !item.separator && !item.disabled);
}

function placeMenu(anchor: HTMLElement, align: MenuAlign): CSSProperties {
  const rect = anchor.getBoundingClientRect();
  const next: CSSProperties = {
    position: "fixed",
    top: rect.bottom + 4,
    zIndex: 80,
  };
  if (align === "end") next.right = Math.max(8, window.innerWidth - rect.right);
  else next.left = Math.max(8, rect.left);
  return next;
}

function MenuSurface({
  items,
  onClose,
  style,
  labelledBy,
}: {
  items: MenuItem[];
  onClose: () => void;
  style?: CSSProperties;
  labelledBy?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const first = listRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])');
    first?.focus({ preventScroll: true });
  }, []);

  const handleKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const root = listRef.current;
    if (!root) return;
    const nodes = [...root.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')];
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      nodes[(index + 1 + nodes.length) % nodes.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      nodes[(index - 1 + nodes.length) % nodes.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      nodes[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      nodes[nodes.length - 1]?.focus();
    } else if (event.key === "Tab") {
      event.preventDefault();
      const step = event.shiftKey ? -1 : 1;
      nodes[(index + step + nodes.length) % nodes.length]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "Enter" || event.key === " ") {
      const active = enabledItems(items).find((item) => item.key === (document.activeElement as HTMLElement | null)?.dataset.menuKey);
      if (active && !active.disabled) {
        event.preventDefault();
        active.onSelect?.();
        onClose();
      }
    }
  };

  return (
    <div
      ref={listRef}
      className="wb-menu"
      role="menu"
      data-surface="float-menu"
      aria-labelledby={labelledBy}
      style={style}
      onKeyDown={handleKey}
    >
      {items.map((item) =>
        item.separator ? (
          <div key={item.key} className="wb-menu__sep" role="separator" />
        ) : (
          <button
            key={item.key}
            type="button"
            className="wb-menu__item"
            role="menuitem"
            data-menu-key={item.key}
            disabled={item.disabled}
            aria-disabled={item.disabled || undefined}
            tabIndex={-1}
            onClick={() => {
              if (item.disabled) return;
              item.onSelect?.();
              onClose();
            }}
          >
            {item.icon ? <Icon name={item.icon} /> : <span className="wb-menu__gap" />}
            <span className="wb-menu__label">{item.label}</span>
            {item.hint ? <span className="wb-menu__hint">{item.hint}</span> : null}
          </button>
        ),
      )}
    </div>
  );
}

function useOutsideClose(
  open: boolean,
  onClose: () => void,
  anchor: { current: HTMLElement | null },
  extra?: { current: HTMLElement | null },
) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (anchor.current?.contains(target) || extra?.current?.contains(target)) return;
      // The guide card sits outside the menu. Closing on that press moves the card before Next can fire.
      if (target instanceof Element && target.closest("[data-surface=guide]")) return;
      onClose();
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open, onClose, anchor, extra]);
}

export function MenuButton({
  label,
  icon,
  items,
  align = "start",
  compact = false,
}: {
  label: string;
  icon?: IconName;
  items: MenuItem[];
  align?: MenuAlign;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const [pos, setPos] = useState<CSSProperties>({});

  const close = useCallback(() => {
    setOpen(false);
    btnRef.current?.focus();
  }, []);

  useOutsideClose(open, close, btnRef, menuRef);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    setPos(placeMenu(btnRef.current, align));
  }, [open, align, items.length]);

  // The button is already on screen when the menu opens. Place the menu in this
  // render so the guide measures it under the button, not at the end of the page.
  const menuStyle = open && btnRef.current ? placeMenu(btnRef.current, align) : pos;

  return (
    <div className="wb-menu-wrap">
      <button
        ref={btnRef}
        type="button"
        id={id}
        className={compact ? "wb-menu-btn is-compact" : "wb-menu-btn"}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {icon ? <Icon name={icon} /> : null}
        {compact ? <span className="sr-only">{label}</span> : <span>{label}</span>}
        {compact ? null : <Icon name="chevron-down" size={12} />}
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div ref={menuRef}>
              <MenuSurface items={items} onClose={close} style={menuStyle} labelledBy={id} />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function ContextMenu({
  x,
  y,
  items,
  open = true,
  onClose,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  open?: boolean;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ position: "fixed", left: x, top: y, zIndex: 90 });

  useOutsideClose(open, onClose, menuRef);

  // Layout effect: read the opener before the menu moves focus to its first item.
  useLayoutEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      const now = document.activeElement;
      if (opener?.isConnected && (!now || now === document.body || now.closest('[role="menu"]'))) opener.focus({ preventScroll: true });
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const node = menuRef.current?.querySelector<HTMLElement>(".wb-menu");
    const width = node?.offsetWidth ?? 220;
    const height = node?.offsetHeight ?? 160;
    const left = Math.min(x, Math.max(8, window.innerWidth - width - 8));
    const top = Math.min(y, Math.max(8, window.innerHeight - height - 8));
    setPos({ position: "fixed", left, top, zIndex: 90 });
  }, [open, x, y, items.length]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div ref={menuRef} data-surface="context-menu">
      <MenuSurface items={items} onClose={onClose} style={pos} />
    </div>,
    document.body,
  );
}
