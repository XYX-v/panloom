import type { RailSection } from "../ui/benchUi";
import type { IconName } from "../ui/Icon";
import type { Lang } from "../../content/copy";

export const RAIL_META: {
  id: RailSection;
  icon: IconName;
  zh: string;
  en: string;
  shortcut: string;
}[] = [
  { id: "data", icon: "database", zh: "数据", en: "Data", shortcut: "Alt+1" },
  { id: "layers", icon: "layers", zh: "图层", en: "Layers", shortcut: "Alt+2" },
  { id: "haps", icon: "dna", zh: "路径", en: "Paths", shortcut: "Alt+3" },
  { id: "models", icon: "model", zh: "模型", en: "Models", shortcut: "Alt+4" },
  { id: "audit", icon: "shield", zh: "对账", en: "Audit", shortcut: "Alt+5" },
  { id: "export", icon: "download", zh: "导出", en: "Export", shortcut: "Alt+6" },
];

export function railLabel(id: RailSection, lang: Lang): string {
  const item = RAIL_META.find((entry) => entry.id === id);
  if (!item) return id;
  return lang === "zh" ? item.zh : item.en;
}
