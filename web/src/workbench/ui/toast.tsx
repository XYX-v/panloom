import { create } from "zustand";
import type { Lang } from "../../content/copy";
import { Icon } from "./Icon";

export type ToastKind = "ok" | "info" | "warn";

export interface ToastItem {
  id: number;
  msg: string;
  kind: ToastKind;
}

interface ToastState {
  items: ToastItem[];
  last: string | null;
  push: (msg: string, kind?: ToastKind) => void;
  dismiss: (id: number) => void;
}

const DISMISS_MS = 2400;
const MAX_TOASTS = 3;
let nextId = 1;

export const useToasts = create<ToastState>((set, get) => ({
  items: [],
  last: null,
  push: (msg, kind = "info") => {
    const id = nextId++;
    set((state) => ({
      last: msg,
      items: [...state.items, { id, msg, kind }].slice(-MAX_TOASTS),
    }));
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        get().dismiss(id);
      }, DISMISS_MS);
    }
  },
  dismiss: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),
}));

export function toast(msg: string, kind: ToastKind = "info"): void {
  useToasts.getState().push(msg, kind);
}

export function announce(msg: string): void {
  useToasts.setState({ last: msg });
}

const KIND_ICON = {
  ok: "check",
  info: "info",
  warn: "warn",
} as const;

export function ToastHost({ lang }: { lang: Lang }) {
  const items = useToasts((s) => s.items);
  const dismiss = useToasts((s) => s.dismiss);
  const close = lang === "zh" ? "关闭" : "Dismiss";

  return (
    <div className="wb-toasts" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`wb-toast wb-toast--${item.kind}`} data-kind={item.kind} data-surface="toast" role="status">
          <Icon name={KIND_ICON[item.kind]} size={14} />
          <span className="wb-toast__msg">{item.msg}</span>
          <button type="button" className="wb-toast__x" onClick={() => dismiss(item.id)} aria-label={close}>
            <Icon name="x" size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
