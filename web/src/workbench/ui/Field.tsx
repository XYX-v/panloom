import type { ReactNode } from "react";

export function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="wb-field">
      <label className="wb-field__label" htmlFor={htmlFor}>
        {label}
      </label>
      <div className="wb-field__control">{children}</div>
    </div>
  );
}
