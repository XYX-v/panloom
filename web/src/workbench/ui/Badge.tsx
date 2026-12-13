import type { ReactNode } from "react";

export type BadgeVariant = "count" | "status";
export type BadgeStatus = "ok" | "warn" | "info" | "mute";

export function Badge({
  variant = "count",
  count,
  status = "info",
  children,
}: {
  variant?: BadgeVariant;
  count?: number | string;
  status?: BadgeStatus;
  children?: ReactNode;
}) {
  const kind = variant === "count" ? "count" : status;
  const body = variant === "count" ? (count ?? children) : (children ?? count);
  return (
    <span className={`wb-badge wb-badge--${kind}`} data-variant={variant} data-status={variant === "status" ? status : undefined}>
      {body}
    </span>
  );
}
