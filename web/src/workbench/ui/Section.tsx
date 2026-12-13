import { useCallback, useId, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

const SECTION_KEY = "panloom.bench.sections";

function getStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readOpen(key: string | undefined, defaultOpen: boolean): boolean {
  const storage = getStorage();
  if (!key || !storage) return defaultOpen;
  try {
    const raw = storage.getItem(SECTION_KEY);
    if (!raw) return defaultOpen;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const value = parsed[key];
    return typeof value === "boolean" ? value : defaultOpen;
  } catch {
    return defaultOpen;
  }
}

function writeOpen(key: string, open: boolean): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(SECTION_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    parsed[key] = open;
    storage.setItem(SECTION_KEY, JSON.stringify(parsed));
  } catch {
    /* private mode */
  }
}

export function Section({
  icon,
  title,
  right,
  defaultOpen = true,
  persistKey,
  children,
}: {
  icon?: IconName;
  title: string;
  right?: ReactNode;
  defaultOpen?: boolean;
  persistKey?: string;
  children?: ReactNode;
}) {
  const headingId = useId();
  const [open, setOpen] = useState(() => readOpen(persistKey, defaultOpen));

  const toggle = useCallback(() => {
    setOpen((current) => {
      const next = !current;
      if (persistKey) writeOpen(persistKey, next);
      return next;
    });
  }, [persistKey]);

  return (
    <section className="wb-section" data-open={open}>
      <h3 className="wb-section__head">
        <button
          type="button"
          className="wb-section__toggle"
          aria-expanded={open}
          aria-controls={headingId}
          onClick={toggle}
        >
          <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />
          {icon ? <Icon name={icon} /> : null}
          <span className="wb-section__title">{title}</span>
        </button>
        {right ? <div className="wb-section__right">{right}</div> : null}
      </h3>
      {open ? (
        <div id={headingId} className="wb-section__body">
          {children}
        </div>
      ) : null}
    </section>
  );
}
