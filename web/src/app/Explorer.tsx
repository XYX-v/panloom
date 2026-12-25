import type { ReactNode } from "react";

interface Props {
  id: string;
  title: string;
  lead: string;
  controls: ReactNode;
  caption: ReactNode;
  downloads?: ReactNode;
  result: ReactNode;
  next?: ReactNode;
  page?: boolean;
  children: ReactNode;
}

export function Explorer({ id, title, lead, controls, caption, downloads, result, next, page, children }: Props) {
  return (
    <section className={page ? "explorer explorer--page" : "explorer"} id={id}>
      <div className="wrap">
        <h2>{title}</h2>
        <p className="lead">{lead}</p>
        <div className="explorer__grid">
          <aside className="explorer__controls">{controls}</aside>
          <div className="explorer__viz">{children}</div>
        </div>
        <div className="explorer__caption">
          <div>{caption}</div>
          {downloads ? <div className="explorer__downloads">{downloads}</div> : null}
        </div>
        <p className="result" role="status">
          {result}
        </p>
        {next}
      </div>
    </section>
  );
}

interface FieldProps {
  label: string;
  children: ReactNode;
}

export function Field({ label, children }: FieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

interface PillOption<T extends string> {
  key: T;
  label: string;
  disabled?: boolean;
  title?: string;
}

export function Pills<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: PillOption<T>[];
  onChange: (key: T) => void;
}) {
  return (
    <div className="field">
      <span id={`${legend.replace(/\s+/g, "-")}-label`}>{legend}</span>
      <div className="pills" role="radiogroup" aria-labelledby={`${legend.replace(/\s+/g, "-")}-label`}>
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            role="radio"
            className={option.key === value ? "pill is-on" : "pill"}
            data-key={option.key}
            aria-checked={option.key === value}
            disabled={option.disabled}
            title={option.title}
            onClick={() => onChange(option.key)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
