import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export interface EmptyAction {
  key: string;
  label: string;
  icon?: IconName;
  onClick: () => void;
}

export function EmptyState({
  icon,
  title,
  actions = [],
  children,
}: {
  icon?: IconName;
  title: string;
  actions?: EmptyAction[];
  children?: ReactNode;
}) {
  return (
    <div className="wb-empty">
      {icon ? (
        <div className="wb-empty__icon">
          <Icon name={icon} size={22} />
        </div>
      ) : null}
      <p className="wb-empty__title">{title}</p>
      {children ? <div className="wb-empty__body">{children}</div> : null}
      {actions.length > 0 ? (
        <div className="wb-empty__actions">
          {actions.map((action) => (
            <button key={action.key} type="button" className="wb-empty__action" onClick={action.onClick}>
              {action.icon ? <Icon name={action.icon} /> : null}
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
