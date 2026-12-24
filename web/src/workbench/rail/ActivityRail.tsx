import { useEffect } from "react";
import type { Lang } from "../../content/copy";
import { useBenchUi, type RailSection } from "../ui/benchUi";
import { Icon } from "../ui/Icon";
import { RAIL_META } from "./meta";

export function ActivityRail({ lang }: { lang: Lang }) {
  const rail = useBenchUi((s) => s.rail);
  const sideOpen = useBenchUi((s) => s.sideOpen);
  const setRail = useBenchUi((s) => s.setRail);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.metaKey || event.ctrlKey) return;
      const index = Number(event.key) - 1;
      const item = RAIL_META[index];
      if (!item) return;
      event.preventDefault();
      setRail(item.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setRail]);

  return (
    <nav className="wb-rail" data-guide="rail" role="tablist" aria-orientation="vertical" aria-label={lang === "zh" ? "工作台栏" : "Workbench rail"}>
      {RAIL_META.map((item) => {
        const label = lang === "zh" ? item.zh : item.en;
        const selected = sideOpen && rail === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            className={selected ? "wb-rail__btn is-on" : "wb-rail__btn"}
            aria-selected={selected}
            aria-label={label}
            title={`${label} ${item.shortcut}`}
            data-rail={item.id}
            onClick={() => setRail(item.id as RailSection)}
          >
            <Icon name={item.icon} size={16} />
            <span className="wb-rail__name">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
