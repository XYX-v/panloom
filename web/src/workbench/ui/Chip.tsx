import type { ReactNode } from "react";
import { Icon } from "./Icon";

export type ChipVariant = "default" | "on" | "pair-a" | "pair-b";

export function Chip({
  variant = "default",
  color,
  onClick,
  onRemove,
  disabled,
  children,
}: {
  variant?: ChipVariant;
  color?: string;
  onClick?: () => void;
  onRemove?: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const inner = (
    <>
      {color ? <span className="wb-chip__dot" style={{ background: color }} /> : null}
      <span className="wb-chip__label">{children}</span>
    </>
  );

  return (
    <div className={`wb-chip wb-chip--${variant}`} data-variant={variant} aria-disabled={disabled || undefined}>
      {onClick ? (
        <button
          type="button"
          className="wb-chip__main"
          disabled={disabled}
          aria-pressed={variant === "on" ? true : undefined}
          onClick={onClick}
        >
          {inner}
        </button>
      ) : (
        <span className="wb-chip__main">{inner}</span>
      )}
      {onRemove ? (
        <button
          type="button"
          className="wb-chip__x"
          aria-label="Remove"
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
        >
          <Icon name="x" size={12} />
        </button>
      ) : null}
    </div>
  );
}
